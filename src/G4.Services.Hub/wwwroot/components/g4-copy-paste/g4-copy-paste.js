/*
 * G4(TM) copy and paste: a G4 designer plugin (see components/g4-designer-plugins).
 *
 * Lets the user copy a step of the canvas with everything inside it, and paste it in the same automation,
 * in another tab, or between the Hub page and VS Code: from the right-click menu, or with Ctrl/Cmd+C and
 * Ctrl/Cmd+V on the selected step. Duplicate, or Ctrl/Cmd+D, does both at once and leaves the clipboard alone.
 *
 * Contract:
 * - The clipboard is the system's. A copy is JSON text: { "g4ClipboardType": "sqd-steps", "steps": [...] },
 *   with the designer's steps as they are. Any other clipboard text is ignored.
 * - A pasted step is an exact copy, flags and all; only the ids are new. It becomes the selected step, and
 *   one Undo removes it.
 * - "Paste inside" makes the copy the first step of a region and pushes the others down; a switch has one
 *   such item per branch. "Paste after" puts it after the step. On an empty canvas, Paste adds the first
 *   step. The clipboard can be read only after the click, so the menu always offers every place, and a copy
 *   that does not belong in that place is refused with a notice; the places are those of the page's own
 *   placement rules (js/validators.js).
 * - Ctrl/Cmd+V on a region tries its inside first, then the place after it. Right after copying that same
 *   region the copy goes after it, so a region never lands inside itself by accident.
 * - Duplicate in the menu is the designer's own item, which the plugin turns on (the isDuplicable setting).
 * - A paste or a duplicate asks the designer's own canInsertStep setting first, as a drop from the toolbox
 *   does, so a canvas that takes no steps now (an open template) takes none from here either.
 * - The shortcuts use the page's copy and paste events, which need no clipboard permission, and leave
 *   text fields and selected text to the browser.
 * - Uses only what the designer bundle exports and the designer's configuration: the contextMenu designer
 *   extension and the customActionHandler setting, each added to what the configuration already has. It
 *   never edits js/canvas.umd.js or js/canvas.js.
 */
(() => {
    'use strict';

    // Component name: the CSS block name of the notice.
    const COMPONENT_NAME = 'g4-copy-paste';

    // Plugin name: how the plugin host names the plugin in its reports.
    const PLUGIN_NAME = 'copy-paste';

    // Marks clipboard text as designer steps, so any other text is told apart.
    const CLIPBOARD_TYPE = 'sqd-steps';

    // Clipboard format of the copied text; plain text is the one every application reads.
    const CLIPBOARD_FORMAT = 'text/plain';

    // Type of the designer action that reports pasted steps.
    const INSERT_ACTION_TYPE = `${COMPONENT_NAME}:insert`;

    // Places of the items in the right-click menu: after Select (20), before Disable (28) and Delete (30).
    const COPY_ITEM_ORDER = 22;
    const PASTE_INSIDE_ITEM_ORDER = 24;
    const PASTE_ITEM_ORDER = 25;

    // How long a notice stays, long enough to read one sentence.
    const NOTICE_DURATION_MILLISECONDS = 5000;

    // What the user is told when a copy or a paste could not be done.
    const CLIPBOARD_BLOCKED_NOTICE = 'The clipboard could not be reached. Allow clipboard access for this page, or use '
        + 'Ctrl+C and Ctrl+V.';
    const PLACE_REFUSED_NOTICE = 'This step cannot be pasted here. Stages go at the top level, jobs into a stage, and '
        + 'actions into a job.';
    const READ_ONLY_NOTICE = 'Steps cannot be added here: this view is read-only.';

    // Fields that take text; while one has the focus, the shortcuts belong to it.
    const TEXT_FIELD_SELECTOR = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])';

    // The page's placement rules, by name; a pasted step must pass each of them.
    const PLACEMENT_RULE_NAMES = [
        'confirmContentRule',
        'confirmInputActionPlacement',
        'confirmJobPlacement',
        'confirmParallelPlacement',
        'confirmRulePlacement',
        'confirmStagePlacement'
    ];

    /**
     * Copies and pastes the steps of one designer.
     *
     * @remarks
     * Owns explicit per-designer state rather than module state, since a page can create more than one
     * designer. The designer's own action handler reports a paste, so Undo, the redraw, and the changed
     * mark of the VS Code file follow as for any other edit.
     */
    class G4CopyPasteSession {
        // Access to the system clipboard, from the plugin host.
        #clipboard = null;

        // The designer's configuration, whose canInsertStep setting is asked before every paste.
        #configuration = null;

        // The designer's way to run the configuration's action handler.
        #customActionApi = null;

        // The designer, once it was created; the menu and the shortcuts work only after that.
        #designer = null;

        /**
         * Creates the session of one designer.
         *
         * @param {Object} configuration - The designer's configuration. It is read at every paste, not
         *     here, since the plugins registered after this one still add to it.
         */
        constructor(configuration) {
            this.#configuration = configuration;
        }

        /**
         * Connects the session to its designer once the designer is created.
         *
         * @remarks
         * The listeners stay for the life of the page, as the designer does. The "before" events matter in
         * VS Code: it runs Ctrl+C and Ctrl+V as browser commands, and the browser drops a command on a page
         * without selected text unless the page claims it there.
         *
         * @param {Object} designer - The created designer.
         * @param {Object} stateContext - The plugin's saved state, which this plugin does not use.
         * @param {{ readText: Function, writeText: Function }} clipboard - Access to the system clipboard.
         */
        attach(designer, stateContext, clipboard) {
            this.#designer = designer;
            this.#clipboard = clipboard;

            // Claim the command when the shortcut is for the canvas, so the browser sends the event itself.
            const onBeforeShortcut = (event) => {
                if (this.#testCanvasShortcut(event)) {
                    event.preventDefault();
                }
            };

            document.addEventListener('beforecopy', onBeforeShortcut);
            document.addEventListener('beforepaste', onBeforeShortcut);
            document.addEventListener('copy', (event) => this.#onCopy(event));
            document.addEventListener('keydown', (event) => this.#onKeyDown(event));
            document.addEventListener('paste', (event) => this.#onPaste(event));
        }

        /**
         * Returns the plugin's items for the right-click menu.
         *
         * @param {Object | null} step - The step under the pointer; null on the empty canvas.
         * @param {Array<Object>} parentSequence - The sequence that holds the step, or the canvas's own.
         * @returns {Array<Object>} The items; empty when there is nothing to copy or paste here.
         */
        getMenuItems(step, parentSequence) {
            const isReadonly = this.#designer.isReadonly();

            // The empty canvas takes a paste only while the automation has no step to paste after.
            if (step === null) {
                const isPasteOffered = !isReadonly && parentSequence.length === 0;

                return isPasteOffered
                    ? [this.#newPasteItem('Paste', PASTE_ITEM_ORDER, { index: 0, sequence: parentSequence })]
                    : [];
            }

            // Copying changes nothing, so it is offered during a run too.
            const copyItem = {
                callback: () => this.#copyToClipboard(step),
                label: 'Copy',
                order: COPY_ITEM_ORDER
            };

            if (isReadonly) {
                return [copyItem];
            }

            // Offer the top of every part of the step, then the place after the step.
            const placeAfter = getPlaceAfter(step, parentSequence);
            const insideItems = getInsidePlaces(step)
                .map((place) => this.#newPasteItem(place.label, PASTE_INSIDE_ITEM_ORDER, place));

            return [copyItem, ...insideItems, this.#newPasteItem('Paste after', PASTE_ITEM_ORDER, placeAfter)];
        }

        /**
         * Keeps the designer's way to run actions, which the menu extension receives.
         *
         * @param {Object} customActionApi - The designer's custom action access.
         */
        setCustomActionApi(customActionApi) {
            this.#customActionApi = customActionApi;
        }

        /**
         * Puts a step on the system clipboard from the menu.
         *
         * @param {Object} step - The step to copy.
         */
        async #copyToClipboard(step) {
            try {
                await this.#clipboard.writeText(convertToClipboardText(step));
            } catch (error) {
                console.warn('G4 copy and paste: the step could not be copied.', error);
                showNotice(CLIPBOARD_BLOCKED_NOTICE);
            }
        }

        /**
         * Returns the selected step with the sequence that holds it.
         *
         * @returns {{ parentSequence: Array<Object>, step: Object } | null} The step; null when none is selected.
         */
        #getSelection() {
            const stepId = this.#designer.getSelectedStepId();

            if (!stepId) {
                return null;
            }

            return this.#designer.getWalker().getParentSequence(this.#designer.getDefinition(), stepId);
        }

        /**
         * Adds steps to the automation as one change, and shows the first one.
         *
         * @param {Array<Object>} newSteps - The steps to add, with ids of their own.
         * @param {{ index: number, sequence: Array<Object> }} place - Where to add them.
         */
        #insertSteps(newSteps, place) {
            const designer = this.#designer;
            const [firstStep] = newSteps;

            // Add the steps, then report them as one change, so one Undo removes them.
            place.sequence.splice(place.index, 0, ...newSteps);
            this.#customActionApi.trigger({ type: INSERT_ACTION_TYPE }, firstStep, place.sequence);

            // Draw the step now rather than with the designer's late redraw, so it can be selected and shown.
            designer.updateRootComponent();
            designer.selectStepById(firstStep.id);

            if (!testStepInView(firstStep.id)) {
                designer.moveViewportToStep(firstStep.id);
            }
        }

        /**
         * Creates one Paste item of the right-click menu.
         *
         * @param {string} label - The item's text.
         * @param {number} order - The item's place in the menu.
         * @param {{ index: number, sequence: Array<Object> }} place - Where the item pastes.
         * @returns {Object} The menu item.
         */
        #newPasteItem(label, order, place) {
            return { callback: () => this.#pasteFromClipboard(place), label, order };
        }

        /**
         * Copies the selected step when the user presses Ctrl/Cmd+C on the canvas.
         *
         * @param {ClipboardEvent} event - The page's copy event.
         */
        #onCopy(event) {
            const selection = this.#testCanvasShortcut(event) ? this.#getSelection() : null;

            // Without a selected step there is nothing to copy, and the clipboard stays as it is.
            if (selection === null) {
                return;
            }

            event.clipboardData.setData(CLIPBOARD_FORMAT, convertToClipboardText(selection.step));
            event.preventDefault();
        }

        /**
         * Duplicates the selected step when the user presses Ctrl/Cmd+D on the canvas.
         *
         * @param {KeyboardEvent} event - The page's key press.
         */
        #onKeyDown(event) {
            const isShortcut = testDuplicateKey(event) && this.#testCanvasShortcut(event);
            const selection = isShortcut && !this.#designer.isReadonly() ? this.#getSelection() : null;

            if (selection === null) {
                return;
            }

            // Keep the browser from adding a bookmark instead.
            event.preventDefault();

            // A key that is held down makes one copy, not one per repeat.
            if (event.repeat) {
                return;
            }

            const { parentSequence, step } = selection;
            const newSteps = [newStepCopy(step)];
            const place = getPlaceAfter(step, parentSequence);

            if (!this.#testInsertAllowed(newSteps, place)) {
                showNotice(READ_ONLY_NOTICE);

                return;
            }

            this.#insertSteps(newSteps, place);
        }

        /**
         * Pastes at the selected step when the user presses Ctrl/Cmd+V on the canvas.
         *
         * @remarks
         * A selected region takes the copy inside, as its first step, when the copy belongs there; otherwise,
         * and for any other step, the copy goes after it. Without a selection the copy goes to the end of the
         * automation.
         *
         * @param {ClipboardEvent} event - The page's paste event.
         */
        #onPaste(event) {
            if (!this.#testCanvasShortcut(event) || this.#designer.isReadonly()) {
                return;
            }

            // Text that is not a copied step is none of the plugin's business.
            const steps = convertFromClipboardText(event.clipboardData.getData(CLIPBOARD_FORMAT));

            if (steps === null) {
                return;
            }

            event.preventDefault();

            // Without a selected step, the end of the automation is the only place.
            const selection = this.#getSelection();

            if (selection === null) {
                const { sequence } = this.#designer.getDefinition();

                this.#pasteSteps(steps, [{ index: sequence.length, sequence }]);

                return;
            }

            // Try the inside of a region first, unless the copy is of that region itself.
            const { parentSequence, step } = selection;
            const isOwnCopy = steps.some((copiedStep) => copiedStep.id === step.id);
            const insidePlaces = isOwnCopy ? [] : getInsidePlaces(step);

            this.#pasteSteps(steps, [...insidePlaces, getPlaceAfter(step, parentSequence)]);
        }

        /**
         * Pastes the clipboard's steps at a place the user picked in the menu.
         *
         * @param {{ index: number, sequence: Array<Object> }} place - Where to paste.
         */
        async #pasteFromClipboard(place) {
            const definition = this.#designer.getDefinition();
            let text = '';

            // Read the clipboard; the browser may ask the user first.
            try {
                text = await this.#clipboard.readText();
            } catch (error) {
                console.warn('G4 copy and paste: the clipboard could not be read.', error);
                showNotice(CLIPBOARD_BLOCKED_NOTICE);

                return;
            }

            // Reading can take as long as the user does, so the place is used only if it still exists.
            const steps = convertFromClipboardText(text);
            const isPlaceGone = definition !== this.#designer.getDefinition() || this.#designer.isReadonly();

            if (steps === null || isPlaceGone) {
                return;
            }

            this.#pasteSteps(steps, [place]);
        }

        /**
         * Adds copies of the steps at the first place that takes them, and shows the first copy.
         *
         * @param {Array<Object>} steps - The steps from the clipboard.
         * @param {Array<{ index: number, sequence: Array<Object> }>} places - The places to try, in order.
         */
        #pasteSteps(steps, places) {
            const definition = this.#designer.getDefinition();
            const newSteps = steps.map((step) => newStepCopy(step));
            const allowedPlaces = places.filter((candidate) => this.#testInsertAllowed(newSteps, candidate));

            // A canvas that takes no steps now refuses the paste before the placement rules are asked.
            if (allowedPlaces.length === 0) {
                showNotice(READ_ONLY_NOTICE);

                return;
            }

            const place = allowedPlaces.find((candidate) => testPlace(definition, candidate, newSteps));

            if (!place) {
                showNotice(PLACE_REFUSED_NOTICE);

                return;
            }

            this.#insertSteps(newSteps, place);
        }

        /**
         * Tests whether the designer's configuration lets steps be added at a place.
         *
         * @param {Array<Object>} steps - The steps to add.
         * @param {{ index: number, sequence: Array<Object> }} place - Where to add them.
         * @returns {boolean} True when the canInsertStep setting takes every step, or there is no such setting.
         */
        #testInsertAllowed(steps, place) {
            const canInsertStep = this.#configuration.steps?.canInsertStep;

            return steps.every((step) => canInsertStep?.(step, place.sequence, place.index) ?? true);
        }

        /**
         * Tests whether a shortcut is meant for the canvas.
         *
         * @param {ClipboardEvent | KeyboardEvent} event - The page's copy or paste event, or key press.
         * @returns {boolean} False while a text field has the focus, text is selected, or a dialog is open.
         */
        #testCanvasShortcut(event) {
            // Look at the innermost element, since a field can sit inside a component's own tree.
            const [target] = event.composedPath();
            const isTextField = target instanceof Element && target.closest(TEXT_FIELD_SELECTOR) !== null;
            const isTextSelected = document.getSelection()?.isCollapsed === false;
            const isDialogOpen = document.querySelector('g4-modal') !== null;

            return !isTextField && !isTextSelected && !isDialogOpen;
        }
    }

    /**
     * Reads designer steps from clipboard text.
     *
     * @remarks
     * Compute-only. The clipboard holds whatever the user last copied anywhere, so text of any other
     * kind, or steps without the members the designer needs, count as no steps.
     *
     * @param {string} text - The clipboard's text.
     * @returns {Array<Object> | null} The steps; null when the text holds none.
     */
    function convertFromClipboardText(text) {
        // Check one step and everything inside it.
        const testStep = (step) => {
            const isStep = typeof step?.componentType === 'string'
                && typeof step.type === 'string'
                && typeof step.name === 'string'
                && typeof step.pluginName === 'string'
                && typeof step.pluginType === 'string';

            return isStep && getChildSequences(step).every((sequence) => sequence.every(testStep));
        };

        try {
            const content = JSON.parse(text);
            const isSteps = content?.g4ClipboardType === CLIPBOARD_TYPE
                && Array.isArray(content.steps)
                && content.steps.length > 0
                && content.steps.every(testStep);

            return isSteps ? content.steps : null;
        } catch {
            return null;
        }
    }

    /**
     * Converts a step to the text the clipboard keeps.
     *
     * @remarks
     * Compute-only.
     *
     * @param {Object} step - The step to copy, with everything inside it.
     * @returns {string} The clipboard text.
     */
    function convertToClipboardText(step) {
        return JSON.stringify({ g4ClipboardType: CLIPBOARD_TYPE, steps: [step] }, null, 2);
    }

    /**
     * Returns the child sequences of a step: a container's sequence, or a switch's branches.
     *
     * @remarks
     * Compute-only.
     *
     * @param {Object} step - A designer step.
     * @returns {Array<Array<Object>>} The child sequences; empty for a step that holds no steps.
     */
    function getChildSequences(step) {
        if (Array.isArray(step.sequence)) {
            return [step.sequence];
        }

        return Object.values(step.branches ?? {});
    }

    /**
     * Returns the places inside a region: the top of each of its parts.
     *
     * @remarks
     * Compute-only. A switch has one part per branch, so each is named in its own menu item.
     *
     * @param {Object} step - A designer step.
     * @returns {Array<{ index: number, label: string, sequence: Array<Object> }>} The places; empty for a
     *     step that holds no steps.
     */
    function getInsidePlaces(step) {
        if (Array.isArray(step.sequence)) {
            return [{ index: 0, label: 'Paste inside', sequence: step.sequence }];
        }

        return Object
            .entries(step.branches ?? {})
            .map(([name, sequence]) => ({ index: 0, label: `Paste in ${name}`, sequence }));
    }

    /**
     * Returns the place right after a step.
     *
     * @remarks
     * Compute-only.
     *
     * @param {Object} step - A designer step.
     * @param {Array<Object>} parentSequence - The sequence that holds the step.
     * @returns {{ index: number, sequence: Array<Object> }} The place.
     */
    function getPlaceAfter(step, parentSequence) {
        return { index: parentSequence.indexOf(step) + 1, sequence: parentSequence };
    }

    /**
     * Creates the designer extension that adds the plugin's items to the right-click menu.
     *
     * @remarks
     * Compute-only factory. The designer takes one menu extension, the last one, so this one also returns
     * the items of the extension the configuration already had.
     *
     * @param {G4CopyPasteSession} session - The designer's session.
     * @param {Object | undefined} previousMenu - The menu extension the configuration had.
     * @returns {{ createItemsProvider: Function }} The menu extension.
     */
    function newContextMenuExtension(session, previousMenu) {
        return {
            createItemsProvider(customActionApi) {
                const previousProvider = previousMenu?.createItemsProvider(customActionApi);

                // The shortcuts report their paste through the same access as the menu.
                session.setCustomActionApi(customActionApi);

                return {
                    getItems(step, parentSequence, definition) {
                        const previousItems = previousProvider?.getItems(step, parentSequence, definition) ?? [];

                        return [...previousItems, ...session.getMenuItems(step, parentSequence)];
                    }
                };
            }
        };
    }

    /**
     * Creates the designer's action handler: it reports a paste and passes on every other action.
     *
     * @remarks
     * Compute-only factory.
     *
     * @param {Function | undefined} previousHandler - The handler the configuration had.
     * @returns {Function} The handler: (action, step, sequence, context).
     */
    function newCustomActionHandler(previousHandler) {
        return (action, step, sequence, context) => {
            // Any other action belongs to the page or to another plugin.
            if (action.type !== INSERT_ACTION_TYPE) {
                previousHandler?.(action, step, sequence, context);

                return;
            }

            context.notifyStepInserted(step.id);
        };
    }

    /**
     * Creates an exact copy of a step and everything inside it, with new ids.
     *
     * @remarks
     * Compute-only; the given step is not changed, so one clipboard content can be pasted many times.
     *
     * @param {Object} step - The step to copy.
     * @returns {Object} The copy.
     */
    function newStepCopy(step) {
        const { Uid } = globalThis.sequentialWorkflowDesigner;
        const stepCopy = structuredClone(step);

        // Give the copy and every step inside it an id of its own.
        const setNewIds = (currentStep) => {
            currentStep.id = Uid.next();

            for (const sequence of getChildSequences(currentStep)) {
                sequence.forEach(setNewIds);
            }
        };

        setNewIds(stepCopy);

        return stepCopy;
    }

    /**
     * Shows a short notice at the bottom of the page for a few seconds.
     *
     * @param {string} text - The notice's text.
     */
    function showNotice(text) {
        // A new notice replaces the one still shown.
        document.querySelector(`.${COMPONENT_NAME}__notice`)?.remove();

        const notice = document.createElement('div');

        notice.className = `${COMPONENT_NAME}__notice`;
        notice.dataset.testId = 'copy-paste-notice';
        notice.role = 'status';
        notice.textContent = text;

        document.body.append(notice);
        setTimeout(() => notice.remove(), NOTICE_DURATION_MILLISECONDS);
    }

    /**
     * Tests whether a key press is Ctrl+D, or Cmd+D on a Mac.
     *
     * @remarks
     * Compute-only. A keyboard layout without Latin letters reports its own letter, so the key's position
     * decides there.
     *
     * @param {KeyboardEvent} event - The key press.
     * @returns {boolean} True for the shortcut, without Shift or Alt.
     */
    function testDuplicateKey(event) {
        const isModified = (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey;
        const isLatinKey = /^[a-z]$/i.test(event.key);

        return isModified && (isLatinKey ? event.key.toLowerCase() === 'd' : event.code === 'KeyD');
    }

    /**
     * Tests whether steps belong at a place, by the page's own placement rules.
     *
     * @remarks
     * The rules look a step up in the automation, so the steps are put in for the check and taken out
     * again before anything else runs. The lanes of a Parallel container are checked too, since stages or
     * jobs depend on where their container sits.
     *
     * @param {Object} definition - The designer definition.
     * @param {{ index: number, sequence: Array<Object> }} place - The place to test.
     * @param {Array<Object>} steps - The steps to place, not yet in the definition.
     * @returns {boolean} True when every step belongs there.
     */
    function testPlace(definition, place, steps) {
        const testPlacement = (step) => PLACEMENT_RULE_NAMES.every((ruleName) => Validators[ruleName](step, definition));
        const testStepAndLanes = (step) => {
            const lanes = StateMachineSteps.testG4Parallel(step) ? step.sequence : [];

            return [step, ...lanes].every(testPlacement);
        };

        // Put the steps in for the check only; whatever the rules answer, they are taken out again.
        place.sequence.splice(place.index, 0, ...steps);

        try {
            return steps.every(testStepAndLanes);
        } finally {
            place.sequence.splice(place.index, steps.length);
        }
    }

    /**
     * Tests whether a step is drawn fully inside the canvas's visible part.
     *
     * @param {string} stepId - The step's id.
     * @returns {boolean} True when the whole step can be seen.
     */
    function testStepInView(stepId) {
        const workspaceBounds = document.querySelector('.sqd-workspace').getBoundingClientRect();
        const stepBounds = document.querySelector(`[data-step-id="${stepId}"]`).getBoundingClientRect();
        const isInsideWidth = stepBounds.left >= workspaceBounds.left && stepBounds.right <= workspaceBounds.right;
        const isInsideHeight = stepBounds.top >= workspaceBounds.top && stepBounds.bottom <= workspaceBounds.bottom;

        return isInsideWidth && isInsideHeight;
    }

    // Register the plugin; it installs into every designer the page creates.
    globalThis.G4DesignerPlugins?.register({
        name: PLUGIN_NAME,

        /**
         * Installs the plugin into a designer's configuration.
         *
         * @param {Object} configuration - The designer configuration, before the designer is created.
         * @returns {G4CopyPasteSession} The session of that designer.
         */
        install(configuration) {
            const session = new G4CopyPasteSession(configuration);
            const extensions = configuration.extensions ?? [];
            const previousMenu = extensions.findLast((extension) => extension.contextMenu)?.contextMenu;

            // Add the menu items and the action, next to what the configuration already has.
            configuration.extensions = [...extensions, { contextMenu: newContextMenuExtension(session, previousMenu) }];
            configuration.customActionHandler = newCustomActionHandler(configuration.customActionHandler);

            // Turn on the designer's own Duplicate item, unless the page decides about it itself.
            configuration.steps = { isDuplicable: () => true, ...configuration.steps };

            return session;
        }
    });
})();
