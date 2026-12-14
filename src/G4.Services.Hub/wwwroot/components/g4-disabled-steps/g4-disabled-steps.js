/*
 * G4(TM) disabled steps: a G4 designer plugin (see components/g4-designer-plugins).
 *
 * Lets the user disable any step of the canvas (an action, a loop or condition, a Job, a Stage, a
 * Parallel container) from its right-click menu. A disabled step stays in the automation and in the
 * saved file, is drawn dimmed with a "blocked" badge, and is left out of the runs the designer starts.
 *
 * Contract:
 * - The flag is capabilities["sqd:options"].disabled on the step, and on the step's entry in the saved
 *   automation. js/g4-client.js and js/global.js carry every "<vendor>:options" block both ways. An
 *   enabled step has no flag, so it is saved exactly as before.
 * - A disabled region switches off everything inside it. Its steps keep their own flags, so enabling the
 *   region brings back what they were; inside a disabled region the menu offers no Enable or Disable.
 * - This is a client feature: the engine does not know the flag. The plugin removes the disabled steps
 *   from the automation on its way to the Hub, in _connection.invoke("StartAutomation"), so the saved and
 *   exported automation keep them. Anything else that runs a saved file runs its disabled steps too.
 * - A run with nothing left is refused before it reaches the Hub; the canvas shows the reason.
 * - Uses only what the designer bundle exports and the designer's configuration: the badges and
 *   contextMenu designer extensions and the customActionHandler setting, each added to what the
 *   configuration already has. It never edits js/canvas.umd.js or js/canvas.js.
 * - Load after js/global.js, which creates _connection.
 */
(() => {
    'use strict';

    // Component name: the CSS block name of the badge and of a disabled step's group.
    const COMPONENT_NAME = 'g4-disabled-steps';

    // Plugin name: how the plugin host names the plugin in its reports.
    const PLUGIN_NAME = 'disabled-steps';

    // The designer's own vendor block in a step's capabilities, which holds the flag.
    const DESIGNER_OPTIONS_KEY = 'sqd:options';

    // Type of the designer action that disables or enables a step.
    const TOGGLE_ACTION_TYPE = `${COMPONENT_NAME}:toggle`;

    // Place of the item in the right-click menu: after Select (20), before Delete (30).
    const MENU_ITEM_ORDER = 28;

    // Hub method that starts a run; only its automation leaves out the disabled steps.
    const START_METHOD_NAME = 'StartAutomation';

    // Why a run that has nothing left to do is refused.
    const NOTHING_TO_RUN_MESSAGE = 'Nothing to run: every step is disabled.';

    // Plugin whose container sends its steps as one gesture; the engine rejects it when it has none.
    const INPUT_ACTIONS_GROUP_NAME = 'InvokeInputActions';

    // Keys that hold the child entries of an automation entry, besides the branches of a switch.
    const CHILD_ENTRIES_KEYS = ['stages', 'jobs', 'rules', 'transformers'];

    // Geometry of the badge: the size of the designer's own badge, so both line up side by side.
    const BADGE_SIZE_PIXELS = 22;
    const BADGE_ICON_SIZE_PIXELS = 14;

    // SVG path of the "blocked" sign (640 x 640 view box), embedded here for this plugin only.
    const BLOCKED_ICON_PATH = 'M431.2 476.5L163.5 208.8C141.1 240.2 128 278.6 128 320C128 426 214 512 320 512C361.5 512 '
        + '399.9 498.9 431.2 476.5zM476.5 431.2C498.9 399.8 512 361.4 512 320C512 214 426 128 320 128C278.5 128 240.1 '
        + '141.1 208.8 163.5L476.5 431.2zM64 320C64 178.6 178.6 64 320 64C461.4 64 576 178.6 576 320C576 461.4 461.4 '
        + '576 320 576C178.6 576 64 461.4 64 320z';

    // Whether the run filter is on the page's connection; one connection serves every designer of the page.
    let isRunFilterConnected = false;

    /**
     * The "blocked" badge of one step, drawn while the step itself is disabled.
     *
     * @remarks
     * Implements the designer's badge contract: the designer calls update on every badge refresh and
     * places the badge by its view. The badge also marks the step's group, which the styles dim.
     */
    class G4DisabledStepBadge {
        // The group the designer keeps the step's badges in.
        #badgesGroup;

        // The step the badge belongs to.
        #step;

        // The step's own group, which is dimmed while the step is disabled.
        #stepGroup;

        /**
         * Creates the badge of one step.
         *
         * @param {SVGGElement} badgesGroup - The group the designer keeps the step's badges in.
         * @param {SVGGElement} stepGroup - The step's own group.
         * @param {Object} step - The step.
         */
        constructor(badgesGroup, stepGroup, step) {
            this.#badgesGroup = badgesGroup;
            this.#stepGroup = stepGroup;
            this.#step = step;

            // The drawn badge, which the designer reads to place it; null while the step is enabled.
            this.view = null;
        }

        /**
         * Tells the designer that a click on the badge has no command of its own.
         *
         * @returns {null} No command.
         */
        resolveClick() {
            return null;
        }

        /**
         * Draws or removes the badge, so it always matches the step's flag.
         *
         * @param {unknown} result - The refresh result the designer passes from step to step.
         * @returns {unknown} The same result; this badge reports nothing.
         */
        update(result) {
            const isDisabled = testDisabled(this.#step);

            // Dim the step, or draw it as it was.
            this.#stepGroup.classList.toggle(`${COMPONENT_NAME}--disabled`, isDisabled);

            // Draw the badge once when the step becomes disabled, and remove it when it is enabled.
            if (isDisabled && this.view === null) {
                this.view = newBadgeView();
                this.#badgesGroup.appendChild(this.view.g);
            }

            if (!isDisabled && this.view !== null) {
                this.view.g.remove();
                this.view = null;
            }

            return result;
        }
    }

    /**
     * Serves the right-click menu and the disable action of one designer.
     *
     * @remarks
     * Owns explicit per-designer state rather than module state, since a page can create more than one
     * designer.
     */
    class G4DisabledStepsSession {
        // The designer, once it was created; the menu opens only after that.
        #designer = null;

        /**
         * Connects the session to its designer once the designer is created.
         *
         * @param {Object} designer - The created designer.
         */
        attach(designer) {
            this.#designer = designer;
            connectRunFilter();
        }

        /**
         * Returns the plugin's items for the right-click menu of a step.
         *
         * @param {Object | null} step - The step under the pointer; null on the empty canvas.
         * @param {Array<Object>} parentSequence - The sequence that holds the step.
         * @param {Object} customActionApi - The designer's way to run the configuration's action handler.
         * @returns {Array<Object>} The items; empty when the step cannot be changed now.
         */
        getMenuItems(step, parentSequence, customActionApi) {
            // Nothing can be disabled on the empty canvas, or while the designer is read-only (a run).
            if (step === null || this.#designer.isReadonly()) {
                return [];
            }

            // A step inside a disabled region is off because of the region, so the item only says so.
            const isRegionDisabled = this.#designer
                .getStepParents(step)
                .some((parent) => parent !== step && testDisabled(parent));

            if (isRegionDisabled) {
                return [{ label: 'Region is off', order: MENU_ITEM_ORDER }];
            }

            // The designer runs the action through the configuration's handler, which reports the change.
            const onMenuItemClick = () => {
                customActionApi.trigger({ type: TOGGLE_ACTION_TYPE }, step, parentSequence);
            };

            return [{
                callback: onMenuItemClick,
                label: testDisabled(step) ? 'Enable' : 'Disable',
                order: MENU_ITEM_ORDER
            }];
        }
    }

    /**
     * Connects the run filter to the page's Hub connection, once.
     *
     * @remarks
     * Wraps invoke on the connection object the page created, so every run the designer starts passes
     * here, on the Hub page and in VS Code, after the automation was built and before it is sent. Every
     * other Hub call passes through unchanged.
     */
    function connectRunFilter() {
        if (isRunFilterConnected) {
            return;
        }

        // Keep the connection's own method; the filter hands it the automation to run.
        const invoke = _connection.invoke.bind(_connection);

        _connection.invoke = async (methodName, ...methodArguments) => {
            if (methodName !== START_METHOD_NAME) {
                return invoke(methodName, ...methodArguments);
            }

            // Send the run without its disabled steps; a run with nothing left throws, and the canvas shows why.
            const [automation, ...otherArguments] = methodArguments;

            return invoke(methodName, newRunAutomation(automation), ...otherArguments);
        };

        isRunFilterConnected = true;
    }

    /**
     * Creates the designer extension that gives every step its badge.
     *
     * @remarks
     * Compute-only factory.
     *
     * @returns {Object} The badge extension, as the designer's badges list takes it.
     */
    function newBadgeExtension() {
        return {
            createForStep: (badgesGroup, stepView, stepContext) => {
                return new G4DisabledStepBadge(badgesGroup, stepView.g, stepContext.step);
            },
            createStartValue: () => null,
            id: PLUGIN_NAME
        };
    }

    /**
     * Draws the badge: the "blocked" sign on a round background.
     *
     * @returns {{ g: SVGGElement, height: number, width: number }} The badge's view, as the designer
     *     places it.
     */
    function newBadgeView() {
        const { Dom } = globalThis.sequentialWorkflowDesigner;
        const badgeCenter = BADGE_SIZE_PIXELS / 2;
        const iconOffset = (BADGE_SIZE_PIXELS - BADGE_ICON_SIZE_PIXELS) / 2;

        // Draw the round background, the sign, and a tooltip that says what the sign means.
        const group = Dom.svg('g', {
            class: `${COMPONENT_NAME}__badge`,
            'data-test-id': 'disabled-step-badge'
        });
        const background = Dom.svg('circle', {
            class: `${COMPONENT_NAME}__badge-background`,
            cx: badgeCenter,
            cy: badgeCenter,
            r: badgeCenter
        });
        const icon = Dom.svg('svg', {
            class: `${COMPONENT_NAME}__badge-icon`,
            height: BADGE_ICON_SIZE_PIXELS,
            viewBox: '0 0 640 640',
            width: BADGE_ICON_SIZE_PIXELS,
            x: iconOffset,
            y: iconOffset
        });
        const sign = Dom.svg('path', { d: BLOCKED_ICON_PATH });
        const tooltip = Dom.svg('title');

        tooltip.textContent = 'Disabled: left out of the run';

        // Assemble the badge; the designer moves the group to its place.
        icon.appendChild(sign);
        group.append(tooltip, background, icon);

        return { g: group, height: BADGE_SIZE_PIXELS, width: BADGE_SIZE_PIXELS };
    }

    /**
     * Creates the designer extension that adds the plugin's items to the right-click menu.
     *
     * @remarks
     * Compute-only factory. The designer takes one menu extension, the last one, so this one also returns
     * the items of the extension the configuration already had.
     *
     * @param {G4DisabledStepsSession} session - The designer's session.
     * @param {Object | undefined} previousMenu - The menu extension the configuration had.
     * @returns {{ createItemsProvider: Function }} The menu extension.
     */
    function newContextMenuExtension(session, previousMenu) {
        return {
            createItemsProvider(customActionApi) {
                const previousProvider = previousMenu?.createItemsProvider(customActionApi);

                return {
                    getItems(step, parentSequence, definition) {
                        const previousItems = previousProvider?.getItems(step, parentSequence, definition) ?? [];

                        return [...previousItems, ...session.getMenuItems(step, parentSequence, customActionApi)];
                    }
                };
            }
        };
    }

    /**
     * Creates the designer's action handler: it runs this plugin's action and passes on every other one.
     *
     * @remarks
     * Compute-only factory. The change is reported as a move, not as a property change, for one reason:
     * the designer joins consecutive property changes of a step into one Undo step, so one Undo would
     * take back an edit of the step together with disabling it.
     *
     * @param {Function | undefined} previousHandler - The handler the configuration had.
     * @returns {Function} The handler: (action, step, sequence, context).
     */
    function newCustomActionHandler(previousHandler) {
        return (action, step, sequence, context) => {
            // Any other action belongs to the page or to another plugin.
            if (action.type !== TOGGLE_ACTION_TYPE) {
                previousHandler?.(action, step, sequence, context);

                return;
            }

            // Change the flag, then report it: the designer redraws, records Undo, and the file becomes changed.
            setDisabled(step, !testDisabled(step));
            context.notifyStepMoved(step.id);
        };
    }

    /**
     * Returns the automation to run: the given one without its disabled entries.
     *
     * @remarks
     * Compute-only; the given automation is not changed. A Stage, a Job, or a Parallel container that
     * holds nothing after its disabled entries are removed is removed too, and so is an Input Actions
     * Group, which the engine rejects without steps. One that was already empty stays, so it runs or
     * fails as it did before.
     *
     * @param {Object} automation - The automation the designer built.
     * @returns {Object} The automation to send to the Hub.
     * @throws {Error} When every stage is left out, so there is nothing to run.
     */
    function newRunAutomation(automation) {
        // Whether an entry kept nothing of the children it had.
        const testEmptied = (entry, runEntry) => {
            const countChildren = (parent) => CHILD_ENTRIES_KEYS
                .reduce((count, key) => count + (parent[key]?.length ?? 0), 0);

            return countChildren(entry) > 0 && countChildren(runEntry) === 0;
        };

        // Remove the disabled entries of one list, at every depth.
        const newRunEntries = (entries, isContainersList) => {
            const runEntries = [];

            for (const entry of entries) {
                if (testDisabled(entry)) {
                    continue;
                }

                // A container with nothing left is not sent; any other region may run without children.
                const runEntry = newRunEntry(entry);
                const isContainer = isContainersList || entry.pluginName === INPUT_ACTIONS_GROUP_NAME;

                if (isContainer && testEmptied(entry, runEntry)) {
                    continue;
                }

                runEntries.push(runEntry);
            }

            return runEntries;
        };

        // Copy one entry with its child lists filtered; its other members stay as they are, in their order.
        const newRunEntry = (entry) => {
            const runEntry = { ...entry };

            for (const key of CHILD_ENTRIES_KEYS) {
                if (Array.isArray(entry[key])) {
                    const isContainersList = key === 'stages' || key === 'jobs';

                    runEntry[key] = newRunEntries(entry[key], isContainersList);
                }
            }

            // A switch keeps its children by branch; a branch may end up empty, as an unused one is.
            if (entry.branches) {
                const runBranches = Object
                    .entries(entry.branches)
                    .map(([name, entries]) => [name, newRunEntries(entries, false)]);

                runEntry.branches = Object.fromEntries(runBranches);
            }

            return runEntry;
        };

        const runAutomation = newRunEntry(automation);

        // Refuse a run that has nothing left, so the Hub never gets an empty automation.
        if (automation.stages.length > 0 && runAutomation.stages.length === 0) {
            throw new Error(NOTHING_TO_RUN_MESSAGE);
        }

        return runAutomation;
    }

    /**
     * Sets or removes a step's disabled flag.
     *
     * @remarks
     * Mutates the step. Enabling removes the flag, and the designer's options block when nothing else is
     * in it, so an enabled step is saved exactly like one that was never disabled.
     *
     * @param {Object} step - The step.
     * @param {boolean} isDisabled - Whether the step becomes disabled.
     */
    function setDisabled(step, isDisabled) {
        // Take the flag out of the designer's options, and keep whatever else they hold.
        const { [DESIGNER_OPTIONS_KEY]: designerOptions, ...otherCapabilities } = step.capabilities ?? {};
        const { disabled: previousFlag, ...otherOptions } = designerOptions ?? {};
        const options = isDisabled ? { ...otherOptions, disabled: true } : otherOptions;

        step.capabilities = otherCapabilities;

        // Write the options back only when they hold something.
        if (Object.keys(options).length > 0) {
            step.capabilities[DESIGNER_OPTIONS_KEY] = options;
        }
    }

    /**
     * Tests whether a step, or an entry of a built automation, carries the disabled flag itself.
     *
     * @remarks
     * Compute-only. Steps and automation entries keep the flag in the same place.
     *
     * @param {Object | string} entry - The step or the entry; a branch name is never disabled.
     * @returns {boolean} True when it is disabled.
     */
    function testDisabled(entry) {
        return entry?.capabilities?.[DESIGNER_OPTIONS_KEY]?.disabled === true;
    }

    // Register the plugin; it installs into every designer the page creates.
    globalThis.G4DesignerPlugins?.register({
        name: PLUGIN_NAME,

        /**
         * Installs the plugin into a designer's configuration.
         *
         * @param {Object} configuration - The designer configuration, before the designer is created.
         * @returns {G4DisabledStepsSession} The session of that designer.
         */
        install(configuration) {
            const session = new G4DisabledStepsSession();
            const extensions = configuration.extensions ?? [];
            const previousMenu = extensions.findLast((extension) => extension.contextMenu)?.contextMenu;

            // Add the badge and the menu item, next to what the configuration already has.
            configuration.extensions = [...extensions, {
                badges: [newBadgeExtension()],
                contextMenu: newContextMenuExtension(session, previousMenu)
            }];
            configuration.customActionHandler = newCustomActionHandler(configuration.customActionHandler);

            return session;
        }
    });
})();
