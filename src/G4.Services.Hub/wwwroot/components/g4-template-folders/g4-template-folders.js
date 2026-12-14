/*
 * G4(TM) template folders: a G4 designer plugin (see components/g4-designer-plugins).
 *
 * Lets the user look inside a template. A template step gets a round button; the button, the right-click
 * menu, or Enter on the selected step opens the template, and the canvas then shows the template's own
 * steps in place of the automation, like a folder. A template inside a template opens the same way. A path
 * bar over the canvas tells where the user is and leads back; Escape goes up one level.
 *
 * Contract:
 * - A step is a template when capabilities["sqd:options"].source is "template". js/utilities.js writes the
 *   mark from the plugin's manifest whenever a step is created (see Utilities.setTemplateSource); this
 *   plugin reads only the step.
 * - Opening reads the template from the Hub every time (js/g4-client.js, getTemplate), so the canvas shows
 *   the template the Hub runs now. Its rules become steps through the page's own converter (newRuleStep in
 *   js/global.js).
 * - The view is read-only. While a template is open nothing can be added, moved, duplicated, deleted,
 *   pasted or disabled, the editors show copies whose changes go nowhere, and Copy still works, so a step
 *   can be taken out into the automation.
 * - The automation never holds a template's steps. They hang on the template step as a hidden member
 *   (one the designer's copies, Undo snapshots and the saved file all skip), and are taken off when the
 *   template is left. js/g4-client.js builds a template step without child rules in any case.
 * - A run closes an open template, and no template opens during a run, since the run shows its progress
 *   on the automation's own steps. A new or restored automation (load, Undo) closes it too.
 * - The round marks at the top and the bottom of an open template show the plugin's own folder icon in
 *   place of the designer's.
 * - Uses only what the designer bundle exports and the designer's configuration: the uiComponents,
 *   stepComponentViewWrapper, rootComponent and contextMenu designer extensions, the steps, placeholder and editors
 *   settings, and the customActionHandler setting, each added to what the configuration already has. It
 *   never edits js/canvas.umd.js or js/canvas.js.
 * - Register it after the plugins that add menu items and before components/g4-context-menu, and load it
 *   after js/global.js, which creates _client and newRuleStep.
 */
(() => {
    'use strict';

    // Component name: the CSS block name of the button, the path bar and the notice.
    const COMPONENT_NAME = 'g4-template-folders';

    // Plugin name: how the plugin host names the plugin in its reports.
    const PLUGIN_NAME = 'template-folders';

    // Type of the designer action the button on a template step runs.
    const OPEN_ACTION_TYPE = `${COMPONENT_NAME}:open`;

    // The plugin's items in the right-click menu, and their places: Open right after Select (20), Leave last.
    const OPEN_ITEM_LABEL = 'Open template';
    const OPEN_ITEM_ORDER = 21;
    const LEAVE_ITEM_LABEL = 'Leave template';
    const LEAVE_ITEM_ORDER = 90;

    // The items of other plugins that stay in the menu while a template is open; they change nothing.
    const READ_ONLY_ITEM_LABELS = new Set(['Copy']);

    // Name of the first part of the path bar: the automation itself.
    const ROOT_PATH_LABEL = 'Flow';

    // The step member the designer reads a region's steps from.
    const CHILD_STEPS_KEY = 'sequence';

    // How long a notice stays, long enough to read one sentence.
    const NOTICE_DURATION_MILLISECONDS = 5000;

    // What the user is told when a template cannot be opened.
    const RUN_NOTICE = 'A template cannot be opened during a run.';
    const UNREACHABLE_NOTICE = 'The template could not be read from the Hub. Check that the Hub is running.';
    const UNREADABLE_NOTICE = 'The steps of this template could not be shown.';

    // Fields that take text; while one has the focus, the keys belong to it.
    const TEXT_FIELD_SELECTOR = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])';

    // The fields of an editor, which a read-only editor locks.
    const EDITOR_FIELD_SELECTOR = 'input, select, textarea';

    // The fields that still let their text be selected and copied when locked.
    const TEXT_INPUT_TYPES = new Set(['email', 'number', 'password', 'search', 'tel', 'text', 'url']);

    // Geometry of the button on a template step: a circle on the middle of the step's right edge.
    const BUTTON_RADIUS_PIXELS = 9;
    const BUTTON_ICON_SIZE_PIXELS = 12;

    // SVG path of the button's icon, a chevron into the template (640 x 640 view box), embedded here for
    // this plugin only.
    const OPEN_ICON_PATH = 'M471.1 297.4C483.6 309.9 483.6 330.2 471.1 342.7L279.1 534.7C266.6 547.2 246.3 547.2 '
        + '233.8 534.7C221.3 522.2 221.3 501.9 233.8 489.4L403.2 320L233.9 150.6C221.4 138.1 221.4 117.8 233.9 '
        + '105.3C246.4 92.8 266.7 92.8 279.2 105.3L471.2 297.3z';

    // SVG path of the folder icon on the round marks of an open template (640 x 640 view box), embedded
    // here for this plugin only.
    const FOLDER_ICON_PATH = 'M128 512L512 512C547.3 512 576 483.3 576 448L576 208C576 172.7 547.3 144 512 144L362.7 '
        + '144C355.8 144 349 141.8 343.5 137.6L305.1 108.8C294 100.5 280.5 96 266.7 96L128 96C92.7 96 64 124.7 64 '
        + '160L64 448C64 483.3 92.7 512 128 512z';
    const FOLDER_ICON_VIEW_BOX_PIXELS = 640;

    // Size of the folder icon on a round mark; the designer centers an icon of this size there.
    const FOLDER_ICON_SIZE_PIXELS = 18;

    // Class name the designer gives the icon of a round mark.
    const DESIGNER_ROOT_ICON_CLASS = 'sqd-root-start-stop-icon';

    /**
     * Opens and leaves the templates of one designer.
     *
     * @remarks
     * Owns explicit per-designer state rather than module state, since a page can create more than one
     * designer. The open templates are kept as levels, the outermost first; the designer's own folder path
     * holds the ids of the same steps, and the two always change together.
     */
    class G4TemplateFoldersSession {
        // The designer, once it was created; nothing opens before that.
        #designer = null;

        // Whether a template is being read from the Hub, so a second click does not open it twice.
        #isOpening = false;

        // The open templates, the outermost first: { key, step }.
        #levels = [];

        // The path bar's element, once the designer drew its page.
        #pathBar = null;

        // The designer's access to its folder path, which the path bar component receives.
        #pathBarApi = null;

        /**
         * Tells whether a template is open, which makes the whole canvas read-only.
         *
         * @returns {boolean} True while the canvas shows the inside of a template.
         */
        get isOpen() {
            return this.#levels.length > 0;
        }

        /**
         * Connects the session to its designer once the designer is created.
         *
         * @remarks
         * The listeners stay for the life of the page, as the designer does. They listen to the designer's
         * state itself, which reports a change before the canvas is redrawn, so the canvas never draws a
         * template whose steps are gone.
         *
         * @param {Object} designer - The created designer.
         */
        attach(designer) {
            const { DefinitionChangeType } = globalThis.sequentialWorkflowDesigner;

            this.#designer = designer;

            // A new or restored automation has new steps, so the open templates no longer belong to it.
            designer.state.onDefinitionChanged.subscribe((event) => {
                if (event.changeType === DefinitionChangeType.rootReplaced) {
                    this.#clearLevels();
                }
            });

            // A run shows its progress on the automation's own steps, so it closes the open templates.
            designer.state.onIsReadonlyChanged.subscribe((isReadonly) => {
                if (isReadonly) {
                    this.close(0);
                }
            });

            document.addEventListener('keydown', (event) => this.#onKeyDown(event));
        }

        /**
         * Closes the open templates down to a level, and shows the template that was left.
         *
         * @param {number} depth - How many templates stay open; 0 goes back to the automation.
         */
        close(depth) {
            if (depth >= this.#levels.length) {
                return;
            }

            // Take the levels off the path first, so the canvas is redrawn without them.
            const leftLevels = this.#levels.splice(depth);
            const [leftLevel] = leftLevels;

            this.#pathBarApi.setFolderPath(this.#levels.map((level) => level.step.id));

            // Take the templates' steps off their steps, so the automation holds no trace of them.
            for (const level of leftLevels) {
                delete level.step[CHILD_STEPS_KEY];
            }

            // Select the template that was left, so the user sees where they came from.
            this.#designer.selectStepById(leftLevel.step.id);
            this.#updatePathBar();
        }

        /**
         * Returns the plugin's items for the right-click menu.
         *
         * @param {Object | null} step - The step under the pointer; null on the empty canvas.
         * @returns {Array<Object>} The items; empty when there is no template to open or to leave.
         */
        getMenuItems(step) {
            const items = [];

            // Offer opening a template that is not the one the canvas already shows.
            const isOpenable = this.#testOpenable(step) && !this.#designer.isReadonly();

            if (isOpenable) {
                items.push({ callback: () => this.open(step), label: OPEN_ITEM_LABEL, order: OPEN_ITEM_ORDER });
            }

            // Offer the way back from anywhere inside a template.
            if (this.isOpen) {
                items.push({
                    callback: () => this.close(this.#levels.length - 1),
                    label: LEAVE_ITEM_LABEL,
                    order: LEAVE_ITEM_ORDER
                });
            }

            return items;
        }

        /**
         * Creates the path bar, as the designer asks every UI component for its part of the page.
         *
         * @param {Element} root - The designer's own element.
         * @param {Object} api - The designer's access for UI components.
         * @returns {{ destroy: Function, updateLayout: Function }} The component, as the designer keeps it.
         */
        newPathBar(root, api) {
            const pathBar = document.createElement('nav');

            pathBar.ariaLabel = 'Open template';
            pathBar.className = `${COMPONENT_NAME}__path`;
            pathBar.dataset.testId = 'template-path-bar';
            pathBar.hidden = true;
            root.append(pathBar);

            this.#pathBar = pathBar;
            this.#pathBarApi = api.pathBar;

            return { destroy: () => pathBar.remove(), updateLayout: () => undefined };
        }

        /**
         * Opens a template: reads it from the Hub and shows its steps as the canvas.
         *
         * @remarks
         * Reading takes as long as the Hub does, so everything that could have changed meanwhile is checked
         * again before the canvas changes.
         *
         * @param {Object} step - The template's step.
         */
        async open(step) {
            if (this.#isOpening || !this.#testOpenable(step)) {
                return;
            }

            if (this.#designer.isReadonly()) {
                showNotice(RUN_NOTICE);

                return;
            }

            // A template that holds itself would open without an end, so it is not opened again.
            const key = step.pluginName;

            if (this.#levels.some((level) => level.key === key)) {
                showNotice(`The template '${key}' contains itself, so it cannot be opened again here.`);

                return;
            }

            // Read the template as the Hub has it now.
            const definition = this.#designer.getDefinition();
            const depth = this.#levels.length;
            let manifest = null;

            this.#isOpening = true;

            try {
                manifest = await _client.getTemplate(key);
            } catch (error) {
                console.warn(`G4 template folders: the template '${key}' could not be read.`, error);
                showNotice(UNREACHABLE_NOTICE);

                return;
            } finally {
                this.#isOpening = false;
            }

            if (manifest === null) {
                showNotice(`The Hub has no template named '${key}'. It may have been removed or filtered out.`);

                return;
            }

            // The place is used only if it is still there: the same automation, the same level, no run.
            const isPlaceGone = definition !== this.#designer.getDefinition()
                || depth !== this.#levels.length
                || this.#designer.isReadonly();

            if (isPlaceGone) {
                return;
            }

            this.#showLevel(step, key, manifest);
        }

        /**
         * Clears the open templates when their automation was replaced.
         *
         * @remarks
         * The steps of the replaced automation are gone, so there is nothing to take off them; only the
         * designer's folder path still names them.
         */
        #clearLevels() {
            if (!this.isOpen) {
                return;
            }

            this.#levels = [];
            this.#pathBarApi.setFolderPath([]);
            this.#updatePathBar();
        }

        /**
         * Runs the keys of the canvas: Enter opens the selected template, Escape goes up one level.
         *
         * @param {KeyboardEvent} event - The page's key press.
         */
        #onKeyDown(event) {
            const isKey = event.key === 'Enter' || event.key === 'Escape';

            if (!isKey || event.repeat || !testCanvasKey(event)) {
                return;
            }

            // Go up one level.
            if (event.key === 'Escape') {
                if (this.isOpen) {
                    event.preventDefault();
                    this.close(this.#levels.length - 1);
                }

                return;
            }

            // Enter on a focused button or link presses that control, so it is left to it.
            const [target] = event.composedPath();

            if (target instanceof Element && target.closest('a, button') !== null) {
                return;
            }

            // Open the selected step when it is a template.
            const stepId = this.#designer.getSelectedStepId();
            const step = stepId
                ? this.#designer.getWalker().getParentSequence(this.#designer.getDefinition(), stepId).step
                : null;

            if (this.#testOpenable(step)) {
                event.preventDefault();
                this.open(step);
            }
        }

        /**
         * Shows a template's steps as the canvas, one level deeper.
         *
         * @param {Object} step - The template's step.
         * @param {string} key - The template's key.
         * @param {Object} manifest - The template's manifest, as the Hub returned it.
         */
        #showLevel(step, key, manifest) {
            let steps = [];

            // Convert copies of the rules, since the converter completes the rules it is given.
            try {
                steps = (manifest.rules ?? []).map((rule) => newRuleStep(structuredClone(rule)));
            } catch (error) {
                console.warn(`G4 template folders: the steps of the template '${key}' could not be created.`, error);
                showNotice(UNREADABLE_NOTICE);

                return;
            }

            // Hang the steps on the template step as a hidden member: the designer reads it by name, while
            // every copy of the automation (Undo, the clipboard, the saved file) skips it.
            Object.defineProperty(step, CHILD_STEPS_KEY, {
                configurable: true,
                enumerable: false,
                value: steps,
                writable: true
            });

            // Enter the template with its own step selected, so the editor shows what the template takes.
            this.#levels.push({ key, step });
            this.#designer.selectStepById(step.id);
            this.#pathBarApi.setFolderPath(this.#levels.map((level) => level.step.id));
            this.#updatePathBar();
        }

        /**
         * Tests whether a step is a template the canvas can open now.
         *
         * @param {Object | null} step - The step; null when there is none.
         * @returns {boolean} False for any other step, and for the templates that are already open.
         */
        #testOpenable(step) {
            const isOpenLevel = this.#levels.some((level) => level.step === step);

            return step !== null && Utilities.testTemplateSource(step) && !isOpenLevel;
        }

        /**
         * Draws the path bar again: the automation, then every open template, the last one as plain text.
         */
        #updatePathBar() {
            const pathBar = this.#pathBar;

            // Without an open template there is no path to show.
            pathBar.hidden = !this.isOpen;
            pathBar.replaceChildren();

            if (!this.isOpen) {
                return;
            }

            // Every part but the last leads back to its level.
            const labels = [ROOT_PATH_LABEL, ...this.#levels.map((level) => level.step.name)];

            labels.forEach((label, depth) => {
                const isCurrent = depth === labels.length - 1;
                const item = document.createElement(isCurrent ? 'span' : 'button');

                item.className = `${COMPONENT_NAME}__path-item`;
                item.dataset.testId = `template-path-item-${depth}`;
                item.textContent = label;
                item.title = label;

                if (isCurrent) {
                    item.ariaCurrent = 'location';
                    item.classList.add(`${COMPONENT_NAME}__path-item--current`);
                } else {
                    item.type = 'button';
                    item.addEventListener('click', () => this.close(depth));
                }

                pathBar.append(item);

                if (!isCurrent) {
                    pathBar.append(newPathText('path-separator', '›'));
                }
            });

            pathBar.append(newPathText('path-tag', 'Read-only'));
        }
    }

    /**
     * Creates the designer extension that adds the plugin's items to the right-click menu.
     *
     * @remarks
     * Compute-only factory. The designer takes one menu extension, the last one, so this one also returns
     * the items of the extension the configuration already had. While a template is open it keeps only
     * those of them that change nothing.
     *
     * @param {G4TemplateFoldersSession} session - The designer's session.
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
                        const keptItems = session.isOpen
                            ? previousItems.filter((item) => READ_ONLY_ITEM_LABELS.has(item.label))
                            : previousItems;

                        return [...keptItems, ...session.getMenuItems(step)];
                    }
                };
            }
        };
    }

    /**
     * Creates the designer's action handler: it opens a template and passes on every other action.
     *
     * @remarks
     * Compute-only factory.
     *
     * @param {G4TemplateFoldersSession} session - The designer's session.
     * @param {Function | undefined} previousHandler - The handler the configuration had.
     * @returns {Function} The handler: (action, step, sequence, context).
     */
    function newCustomActionHandler(session, previousHandler) {
        return (action, step, sequence, context) => {
            // Any other action belongs to the page or to another plugin.
            if (action.type !== OPEN_ACTION_TYPE) {
                previousHandler?.(action, step, sequence, context);

                return;
            }

            session.open(step);
        };
    }

    /**
     * Creates the editors setting that shows read-only editors while a template is open.
     *
     * @remarks
     * Compute-only factory. A read-only editor is the page's own editor, drawn for a copy and given a
     * context that reports nothing, so whatever the user types never reaches the automation; its fields
     * are locked as well, so they do not look as if they took the change.
     *
     * @param {G4TemplateFoldersSession} session - The designer's session.
     * @param {Object} editors - The editors setting the configuration had.
     * @returns {Object} The editors setting.
     */
    function newEditorsSetting(session, editors) {
        // Lock the fields an editor has now, and those it adds later.
        const setFieldsLocked = (editor) => {
            const setLocked = () => {
                for (const field of editor.querySelectorAll(EDITOR_FIELD_SELECTOR)) {
                    const isTextField = field.tagName === 'TEXTAREA' || TEXT_INPUT_TYPES.has(field.type);

                    // A text field stays readable and copyable; any other field cannot be changed at all.
                    field.readOnly = isTextField;
                    field.disabled = !isTextField;
                }
            };

            setLocked();
            new MutationObserver(setLocked).observe(editor, { childList: true, subtree: true });
            editor.classList.add(`${COMPONENT_NAME}__editor`);
        };

        // A context that takes every report of the editor and passes none of them on.
        const newSilentContext = (editorContext) => {
            const entries = Object
                .entries(editorContext)
                .map(([name, member]) => [name, typeof member === 'function' ? () => undefined : member]);

            return Object.fromEntries(entries);
        };

        // Draw an editor as the page does, or for a copy when a template is open.
        const newProvider = (provider) => {
            return (subject, editorContext, ...otherArguments) => {
                if (!session.isOpen) {
                    return provider(subject, editorContext, ...otherArguments);
                }

                const editor = provider(structuredClone(subject), newSilentContext(editorContext), ...otherArguments);

                setFieldsLocked(editor);

                return editor;
            };
        };

        return {
            ...editors,
            rootEditorProvider: newProvider(editors.rootEditorProvider),
            stepEditorProvider: newProvider(editors.stepEditorProvider)
        };
    }

    /**
     * Draws the open button on a template step: a chevron in a circle on the step's right edge.
     *
     * @param {Object} stepView - The step's view, whose group takes the button.
     * @returns {SVGGElement} The button.
     */
    function newOpenButton(stepView) {
        const { Dom } = globalThis.sequentialWorkflowDesigner;
        const iconOffset = BUTTON_ICON_SIZE_PIXELS / 2;
        const centerX = stepView.width;
        const centerY = stepView.height / 2;

        // Draw the circle, the chevron, and a tooltip that says what the button does.
        const button = Dom.svg('g', {
            class: `${COMPONENT_NAME}__button`,
            'data-test-id': 'template-open-button'
        });
        const background = Dom.svg('circle', {
            class: `${COMPONENT_NAME}__button-background`,
            cx: centerX,
            cy: centerY,
            r: BUTTON_RADIUS_PIXELS
        });
        const icon = Dom.svg('svg', {
            class: `${COMPONENT_NAME}__button-icon`,
            height: BUTTON_ICON_SIZE_PIXELS,
            viewBox: '0 0 640 640',
            width: BUTTON_ICON_SIZE_PIXELS,
            x: centerX - iconOffset,
            y: centerY - iconOffset
        });
        const chevron = Dom.svg('path', { d: OPEN_ICON_PATH });
        const tooltip = Dom.svg('title');

        tooltip.textContent = `${OPEN_ITEM_LABEL} (Enter)`;

        // Assemble the button on top of the step, so it takes the click.
        icon.append(chevron);
        button.append(tooltip, background, icon);
        stepView.g.append(button);

        return button;
    }

    /**
     * Creates a piece of text of the path bar.
     *
     * @param {string} elementName - The CSS element name of the text.
     * @param {string} text - The text.
     * @returns {HTMLSpanElement} The text's element.
     */
    function newPathText(elementName, text) {
        const element = document.createElement('span');

        element.className = `${COMPONENT_NAME}__${elementName}`;
        element.textContent = text;

        return element;
    }

    /**
     * Creates the placeholder setting that offers no place to drop a step while a template is open.
     *
     * @remarks
     * Compute-only factory.
     *
     * @param {G4TemplateFoldersSession} session - The designer's session.
     * @param {Object | undefined} placeholder - The placeholder setting the configuration had.
     * @returns {Object} The placeholder setting.
     */
    function newPlaceholderSetting(session, placeholder) {
        // Ask the configuration's own rule only while the canvas can be changed.
        const newRule = (ruleName) => {
            return (...ruleArguments) => !session.isOpen && (placeholder?.[ruleName]?.(...ruleArguments) ?? true);
        };

        return { ...placeholder, canCreate: newRule('canCreate'), canShow: newRule('canShow') };
    }

    /**
     * Creates the designer extension that draws the canvas's frame: the round marks around the steps.
     *
     * @remarks
     * Compute-only factory. The frame is drawn by the extension the configuration already had, or by the
     * designer's own; inside a folder its round marks then get the plugin's folder icon. The designer
     * draws an icon as a path it scales, so the icon is swapped by giving that path a new shape and scale.
     *
     * @param {Object | undefined} previousRootComponent - The frame extension the configuration had.
     * @returns {{ create: Function }} The frame extension.
     */
    function newRootComponentExtension(previousRootComponent) {
        return {
            create(parentElement, sequence, parentPlaceIndicator, context) {
                const { StartStopRootComponentExtension } = globalThis.sequentialWorkflowDesigner;
                const rootComponent = previousRootComponent ?? StartStopRootComponentExtension.create();
                const component = rootComponent.create(parentElement, sequence, parentPlaceIndicator, context);

                // The designer passes the place of the folder's step only while the canvas shows a folder.
                if (!parentPlaceIndicator) {
                    return component;
                }

                const scale = FOLDER_ICON_SIZE_PIXELS / FOLDER_ICON_VIEW_BOX_PIXELS;

                for (const icon of component.view.g.querySelectorAll(`.${DESIGNER_ROOT_ICON_CLASS}`)) {
                    icon.setAttribute('d', FOLDER_ICON_PATH);
                    icon.setAttribute('transform', `scale(${scale})`);
                }

                return component;
            }
        };
    }

    /**
     * Creates the steps setting that refuses every change of the canvas while a template is open.
     *
     * @remarks
     * Compute-only factory. Each rule answers as the configuration's own rule does, or as the designer
     * does without one, as long as no template is open.
     *
     * @param {G4TemplateFoldersSession} session - The designer's session.
     * @param {Object | undefined} steps - The steps setting the configuration had.
     * @returns {Object} The steps setting.
     */
    function newStepsSetting(session, steps) {
        // The designer's own answers when the configuration has no rule: everything but Duplicate is allowed.
        const defaultAnswers = {
            canDeleteStep: true,
            canInsertStep: true,
            canMoveStep: true,
            isDeletable: true,
            isDraggable: true,
            isDuplicable: false
        };
        const rules = Object.entries(defaultAnswers).map(([ruleName, defaultAnswer]) => {
            const rule = (...ruleArguments) => {
                return !session.isOpen && (steps?.[ruleName]?.(...ruleArguments) ?? defaultAnswer);
            };

            return [ruleName, rule];
        });

        return { ...steps, ...Object.fromEntries(rules) };
    }

    /**
     * Creates the designer extension that draws the open button on every template step.
     *
     * @remarks
     * Compute-only factory. The designer takes one view wrapper, the last one, so this one first lets the
     * wrapper the configuration already had do its part.
     *
     * @param {Object | undefined} previousWrapper - The view wrapper the configuration had.
     * @returns {{ wrap: Function }} The view wrapper.
     */
    function newViewWrapper(previousWrapper) {
        return {
            wrap(view, stepContext) {
                const stepView = previousWrapper?.wrap(view, stepContext) ?? view;
                const { step } = stepContext;

                if (!Utilities.testTemplateSource(step)) {
                    return stepView;
                }

                // Draw the button, then let a click on it run the plugin's action in place of selecting the step.
                const { ClickCommandType } = globalThis.sequentialWorkflowDesigner;
                const button = newOpenButton(stepView);
                const resolveClick = stepView.resolveClick.bind(stepView);

                stepView.resolveClick = (click) => {
                    if (!button.contains(click.element)) {
                        return resolveClick(click);
                    }

                    return {
                        action: { type: OPEN_ACTION_TYPE },
                        sequence: stepContext.parentSequence,
                        step,
                        type: ClickCommandType.triggerCustomAction
                    };
                };

                return stepView;
            }
        };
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
        notice.dataset.testId = 'template-folders-notice';
        notice.role = 'status';
        notice.textContent = text;

        document.body.append(notice);
        setTimeout(() => notice.remove(), NOTICE_DURATION_MILLISECONDS);
    }

    /**
     * Tests whether a key press is meant for the canvas.
     *
     * @param {KeyboardEvent} event - The page's key press.
     * @returns {boolean} False while a text field has the focus, or a dialog or the right-click menu is open.
     */
    function testCanvasKey(event) {
        // Look at the innermost element, since a field can sit inside a component's own tree.
        const [target] = event.composedPath();
        const isTextField = target instanceof Element && target.closest(TEXT_FIELD_SELECTOR) !== null;
        const isOverlayOpen = document.querySelector('g4-modal, .sqd-context-menu') !== null;

        return !isTextField && !isOverlayOpen;
    }

    // Register the plugin; it installs into every designer the page creates.
    globalThis.G4DesignerPlugins?.register({
        name: PLUGIN_NAME,

        /**
         * Installs the plugin into a designer's configuration.
         *
         * @param {Object} configuration - The designer configuration, before the designer is created.
         * @returns {G4TemplateFoldersSession} The session of that designer.
         */
        install(configuration) {
            const session = new G4TemplateFoldersSession();
            const extensions = configuration.extensions ?? [];
            const previousMenu = extensions.findLast((extension) => extension.contextMenu)?.contextMenu;
            const previousRootComponent = extensions.findLast((extension) => extension.rootComponent)?.rootComponent;
            const previousWrapper = extensions
                .findLast((extension) => extension.stepComponentViewWrapper)
                ?.stepComponentViewWrapper;

            // Add the button, the path bar, the folder icon and the menu items, next to what the configuration
            // already has.
            configuration.extensions = [...extensions, {
                contextMenu: newContextMenuExtension(session, previousMenu),
                rootComponent: newRootComponentExtension(previousRootComponent),
                stepComponentViewWrapper: newViewWrapper(previousWrapper),
                uiComponents: [{ create: (root, api) => session.newPathBar(root, api) }]
            }];
            configuration.customActionHandler = newCustomActionHandler(session, configuration.customActionHandler);

            // Make the canvas read-only while a template is open.
            configuration.placeholder = newPlaceholderSetting(session, configuration.placeholder);
            configuration.steps = newStepsSetting(session, configuration.steps);

            if (configuration.editors) {
                configuration.editors = newEditorsSetting(session, configuration.editors);
            }

            return session;
        }
    });
})();
