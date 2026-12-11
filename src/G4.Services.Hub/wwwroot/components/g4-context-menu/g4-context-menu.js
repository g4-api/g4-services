/*
 * G4(TM) context menu: a G4 designer plugin (see components/g4-designer-plugins).
 *
 * Gives the designer's right-click menu its look: a header with the step's name and kind, a bar of icon
 * buttons (Copy, Duplicate, Disable, Delete), then the paste places, then everything else. It adds the
 * keyboard (arrows, Enter, Escape) and keeps the menu inside the window.
 *
 * Contract:
 * - It only arranges the menu. The designer and the other plugins still decide which items there are and
 *   what each one does, so the plugin adds, removes, and runs no item of its own.
 * - Items are told apart by their text, which is all the designer puts on the page. An item this plugin
 *   does not know stays in the list at the bottom, without an icon.
 * - Register it after the plugins that add menu items; it passes their items through unchanged.
 * - Uses only the contextMenu designer extension, added to what the configuration already has, and the
 *   menu element the designer adds to the page. It never edits js/canvas.umd.js or js/canvas.js.
 */
(() => {
    'use strict';

    // Component name: the CSS block name of the menu.
    const COMPONENT_NAME = 'g4-context-menu';

    // Plugin name: how the plugin host names the plugin in its reports.
    const PLUGIN_NAME = 'context-menu';

    // Class names the designer gives the menu, and an item that does something when clicked.
    const DESIGNER_MENU_CLASS = 'sqd-context-menu';
    const DESIGNER_ITEM_CLASS = 'sqd-context-menu-item';

    // Distance the menu keeps from the edges of the window.
    const WINDOW_MARGIN_PIXELS = 8;

    // The parts of the menu under its header, from top to bottom.
    const SECTION_NAMES = ['tools', 'paste', 'more'];

    // Icons, drawn as lines on a 24 by 24 grid.
    const ICON_PATHS = {
        action: 'M13 2L4 14h7l-1 8l9-12h-7z',
        container: 'M4 12a8 8 0 0 1 14-5l2 2M20 4v5h-5M20 12a8 8 0 0 1-14 5l-2-2M4 20v-5h5',
        copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
        delete: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5',
        disable: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18M5.6 5.6l12.8 12.8',
        duplicate: 'M9 9h11v11H9zM5 15H4V4h11v1M14.5 12v5M12 14.5h5',
        enable: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18M8 12l3 3l5-6',
        job: 'M9 3h6v6H9zM3 15h6v6H3zM15 15h6v6h-6zM12 9v3M6 15v-3h12v3',
        parallel: 'M4 4h6v16H4zM14 4h6v16h-6z',
        pasteAfter: 'M4 4h16v7H4zM12 14v7M9 18l3 3l3-3',
        pasteInside: 'M4 4h16v16H4zM12 8v7M9 12l3 3l3-3',
        resetView: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
        select: 'M5 3l6 17l2.5-7.5L21 10z',
        stage: 'M12 3l9 5l-9 5l-9-5zM3 12l9 5l9-5M3 16l9 5l9-5',
        switch: 'M6 3v18M6 12h8a4 4 0 0 0 4-4V4M15 7l3-3l3 3'
    };

    // The items this plugin knows, by their text. The bar shows its buttons in this order.
    const KNOWN_ITEMS = new Map([
        ['Copy', { iconName: 'copy', sectionName: 'tools', shortcutKey: 'C' }],
        ['Duplicate', { iconName: 'duplicate', sectionName: 'tools', shortcutKey: 'D' }],
        ['Disable', { iconName: 'disable', sectionName: 'tools' }],
        ['Enable', { iconName: 'enable', sectionName: 'tools' }],
        ['Region is off', { iconName: 'disable', sectionName: 'tools' }],
        ['Delete', { iconName: 'delete', sectionName: 'tools', shortcut: 'Del' }],
        ['Paste after', { iconName: 'pasteAfter', sectionName: 'paste' }],
        ['Select', { iconName: 'select', sectionName: 'more' }],
        ['Unselect', { iconName: 'select', sectionName: 'more' }],
        ['Reset view', { iconName: 'resetView', sectionName: 'more' }]
    ]);

    // Every other paste item: "Paste", "Paste inside", and "Paste in <branch>".
    const PASTE_LABEL_PATTERN = /^Paste( in.*)?$/;
    const PASTE_ITEM = { iconName: 'pasteInside', sectionName: 'paste' };

    // An item of the designer or of another plugin that this one does not know.
    const UNKNOWN_ITEM = { sectionName: 'more' };

    // The containers with a name of their own, by plugin name.
    const NAMED_KINDS = {
        'G4™ Job': { iconName: 'job', label: 'Job' },
        'G4™ Parallel': { iconName: 'parallel', label: 'Parallel' },
        'G4™ Stage': { iconName: 'stage', label: 'Stage' }
    };

    // The other steps, by the designer's component type.
    const COMPONENT_KINDS = {
        container: { iconName: 'container', label: 'Container' },
        switch: { iconName: 'switch', label: 'Switch' }
    };
    const ACTION_KIND = { iconName: 'action', label: 'Action' };

    // The keys that move through the menu.
    const MOVE_KEYS = new Set(['ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowUp']);

    /**
     * Arranges the right-click menu of one designer each time it opens.
     *
     * @remarks
     * Owns explicit per-designer state rather than module state, since a page can create more than one
     * designer. The designer asks for the menu's items right before it adds the menu to the page, so the
     * step of that question is the step of the next menu.
     */
    class G4ContextMenuSession {
        // What the next menu belongs to: { step }; null once that menu was arranged.
        #request = null;

        /**
         * Starts watching for the designer's menu once the designer is created.
         *
         * @remarks
         * The browser reports the added menu before it draws the page, so the user never sees the
         * designer's own layout first. The watch stays for the life of the page, as the designer does.
         */
        attach() {
            const observer = new MutationObserver((records) => {
                const addedNodes = records.flatMap((record) => [...record.addedNodes]);
                const menu = addedNodes.find((node) => node.classList?.contains(DESIGNER_MENU_CLASS));

                // Arrange only a menu this designer asked the items for.
                if (menu && this.#request !== null) {
                    updateMenu(menu, this.#request.step);
                    this.#request = null;
                }
            });

            observer.observe(document.body, { childList: true });
        }

        /**
         * Keeps the step the menu is about to open on.
         *
         * @param {Object | null} step - The step under the pointer; null on the empty canvas.
         */
        setStep(step) {
            this.#request = { step };
        }
    }

    /**
     * Returns the item the arrow key leads to.
     *
     * @remarks
     * Compute-only. Left and Right walk the bar; Up and Down walk the list, with the bar as one line above
     * it. Both directions wrap around.
     *
     * @param {string} key - The arrow key.
     * @param {Array<Element>} tools - The bar's buttons that can be clicked.
     * @param {Array<Element>} rows - The list's items that can be clicked.
     * @param {Element | null} currentItem - The highlighted item; null when there is none yet.
     * @returns {Element | undefined} The item to highlight; undefined when the key leads nowhere.
     */
    function findNextItem(key, tools, rows, currentItem) {
        const isForward = key === 'ArrowDown' || key === 'ArrowRight';
        const isSideways = key === 'ArrowLeft' || key === 'ArrowRight';
        const items = [...tools, ...rows];
        const direction = isForward ? 1 : -1;

        // The first key press enters the menu from its top or from its bottom.
        if (!items.includes(currentItem)) {
            return items.at(isForward ? 0 : -1);
        }

        // Walk along the bar; the list has nothing beside its items.
        if (isSideways) {
            const toolIndex = tools.indexOf(currentItem);

            return toolIndex < 0 ? undefined : tools.at((toolIndex + direction) % tools.length);
        }

        // Walk the lines: the whole bar counts as one, entered at its first button.
        const lines = [...tools.slice(0, 1), ...rows];
        const lineIndex = tools.includes(currentItem) ? 0 : lines.indexOf(currentItem);

        return lines.at((lineIndex + direction) % lines.length);
    }

    /**
     * Returns the plugin's description of a menu item.
     *
     * @remarks
     * Compute-only.
     *
     * @param {string} label - The item's text.
     * @returns {Object} The item's icon, part of the menu, and shortcut, as far as they are known.
     */
    function getKnownItem(label) {
        const fallbackItem = PASTE_LABEL_PATTERN.test(label) ? PASTE_ITEM : UNKNOWN_ITEM;

        return KNOWN_ITEMS.get(label) ?? fallbackItem;
    }

    /**
     * Returns the text of an item's shortcut.
     *
     * @remarks
     * Compute-only apart from reading the platform: a Mac uses the Command key.
     *
     * @param {Object} knownItem - The plugin's description of the item.
     * @returns {string} The shortcut; empty when the item has none.
     */
    function getShortcutText(knownItem) {
        const { shortcut = '', shortcutKey } = knownItem;

        if (!shortcutKey) {
            return shortcut;
        }

        return /mac/i.test(navigator.platform) ? `⌘${shortcutKey}` : `Ctrl+${shortcutKey}`;
    }

    /**
     * Creates the designer extension that tells the session which step a menu opens on.
     *
     * @remarks
     * Compute-only factory. The designer takes one menu extension, the last one, so this one returns the
     * items of the extension the configuration already had.
     *
     * @param {G4ContextMenuSession} session - The designer's session.
     * @param {Object | undefined} previousMenu - The menu extension the configuration had.
     * @returns {{ createItemsProvider: Function }} The menu extension.
     */
    function newContextMenuExtension(session, previousMenu) {
        return {
            createItemsProvider(customActionApi) {
                const previousProvider = previousMenu?.createItemsProvider(customActionApi);

                return {
                    getItems(step, parentSequence, definition) {
                        session.setStep(step);

                        return previousProvider?.getItems(step, parentSequence, definition) ?? [];
                    }
                };
            }
        };
    }

    /**
     * Draws one icon in the color of the text around it.
     *
     * @param {string} iconName - The icon's name in ICON_PATHS.
     * @returns {SVGSVGElement} The icon.
     */
    function newIcon(iconName) {
        const { Dom } = globalThis.sequentialWorkflowDesigner;
        const icon = Dom.svg('svg', {
            'aria-hidden': 'true',
            class: `${COMPONENT_NAME}__icon`,
            viewBox: '0 0 24 24'
        });

        icon.append(Dom.svg('path', { d: ICON_PATHS[iconName] }));

        return icon;
    }

    /**
     * Creates a piece of text with a class of its own.
     *
     * @param {string} elementName - The CSS element name of the text.
     * @param {string} text - The text.
     * @returns {HTMLSpanElement} The text's element.
     */
    function newText(elementName, text) {
        const element = document.createElement('span');

        element.className = `${COMPONENT_NAME}__${elementName}`;
        element.textContent = text;

        return element;
    }

    /**
     * Runs the keyboard of an open menu.
     *
     * @remarks
     * Enter and Escape send the mouse events the designer's menu listens to, so a key runs and closes the
     * menu exactly as a click does.
     *
     * @param {KeyboardEvent} event - The key press, while the menu or one of its items has the focus.
     * @param {Element} menu - The open menu.
     */
    function onMenuKeyDown(event, menu) {
        const getItems = (sectionName) => {
            const selector = `.${COMPONENT_NAME}__section--${sectionName} .${DESIGNER_ITEM_CLASS}`;

            return [...menu.querySelectorAll(selector)];
        };
        const currentItem = document.activeElement?.closest(`.${DESIGNER_ITEM_CLASS}`) ?? null;

        // Move the highlight.
        if (MOVE_KEYS.has(event.key)) {
            const rows = [...getItems('paste'), ...getItems('more')];

            event.preventDefault();
            findNextItem(event.key, getItems('tools'), rows, currentItem)?.focus();
        }

        // Run the highlighted item, as a click on it would.
        if (event.key === 'Enter' && currentItem !== null) {
            event.preventDefault();
            currentItem.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true }));
        }

        // Close the menu, as a click outside it would.
        if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            document.dispatchEvent(new MouseEvent('mousedown'));
        }
    }

    /**
     * Turns the menu's first line into the header: the step's icon, name, and kind.
     *
     * @param {Element} header - The line the designer wrote the step's name on.
     * @param {Object} step - The step.
     */
    function updateHeader(header, step) {
        const kind = NAMED_KINDS[step.pluginName] ?? COMPONENT_KINDS[step.componentType] ?? ACTION_KIND;
        const name = header.textContent;

        // The full name stays readable on hover when it is too long for the line.
        header.classList.add(`${COMPONENT_NAME}__header`);
        header.title = name;
        header.replaceChildren(newIcon(kind.iconName), newText('label', name), newText('hint', kind.label));
    }

    /**
     * Gives one menu item its icon, its shortcut, and its role.
     *
     * @param {Element} item - The item the designer created.
     * @param {string} shortcutText - The item's shortcut; empty when it has none.
     */
    function updateItem(item, shortcutText) {
        const label = item.textContent;
        const { iconName, sectionName } = getKnownItem(label);
        const isTool = sectionName === 'tools';
        const isClickable = item.classList.contains(DESIGNER_ITEM_CLASS);
        const testName = label.toLowerCase().replaceAll(/[^a-z0-9]+/g, '-');

        // Describe the item to the styles, to assistive technology, and to tests.
        item.classList.add(`${COMPONENT_NAME}__item`);
        item.classList.toggle(`${COMPONENT_NAME}__item--danger`, label === 'Delete');
        item.classList.toggle(`${COMPONENT_NAME}__item--off`, !isClickable);
        item.dataset.testId = `context-menu-${testName}-item`;
        item.role = 'menuitem';
        item.tabIndex = -1;

        if (!isClickable) {
            item.ariaDisabled = 'true';
        }

        // An unknown item keeps an empty icon, so every text in the list starts at the same place.
        const icon = iconName ? newIcon(iconName) : newText('icon', '');

        item.replaceChildren(icon, newText('label', label));

        // The bar has no room for the shortcut, so its buttons tell it on hover.
        if (isTool) {
            item.title = shortcutText ? `${label} (${shortcutText})` : label;

            return;
        }

        item.append(newText('hint', shortcutText));
    }

    /**
     * Arranges a menu the designer just added to the page.
     *
     * @remarks
     * The designer finds a clicked item by its element, so the elements are moved and filled but never
     * replaced.
     *
     * @param {Element} menu - The designer's menu.
     * @param {Object | null} step - The step the menu opened on; null on the empty canvas.
     */
    function updateMenu(menu, step) {
        const elements = [...menu.children];
        const header = step === null ? null : elements.shift();
        const sections = new Map(SECTION_NAMES.map((sectionName) => [sectionName, []]));

        menu.classList.add(COMPONENT_NAME);
        menu.dataset.testId = 'context-menu';
        menu.role = 'menu';
        menu.tabIndex = -1;

        if (header !== null) {
            updateHeader(header, step);
        }

        // Sort the items into the parts; Ctrl+V pastes at the first place, so only that item shows it.
        for (const element of elements) {
            const knownItem = getKnownItem(element.textContent);
            const section = sections.get(knownItem.sectionName);
            const isFirstPaste = knownItem.sectionName === 'paste' && section.length === 0;

            section.push({
                element,
                label: element.textContent,
                shortcutText: getShortcutText(isFirstPaste ? { shortcutKey: 'V' } : knownItem)
            });
        }

        // The bar keeps its own order, whatever order the items arrived in.
        const toolLabels = [...KNOWN_ITEMS.keys()];

        sections.get('tools').sort((first, second) => {
            return toolLabels.indexOf(first.label) - toolLabels.indexOf(second.label);
        });

        // Put each part that has items into a box of its own.
        for (const [sectionName, items] of sections) {
            if (items.length === 0) {
                continue;
            }

            const section = document.createElement('div');

            section.className = `${COMPONENT_NAME}__section ${COMPONENT_NAME}__section--${sectionName}`;
            section.role = 'group';
            items.forEach(({ element, shortcutText }) => updateItem(element, shortcutText));
            section.append(...items.map(({ element }) => element));
            menu.append(section);
        }

        // Releasing the right button over a moved menu must not run the item that is now under the pointer.
        menu.addEventListener('mouseup', (event) => {
            if (event.button !== 0) {
                event.stopPropagation();
            }
        });
        menu.addEventListener('keydown', (event) => onMenuKeyDown(event, menu));

        // Show the whole menu, then give it the keyboard.
        updatePosition(menu);
        menu.focus({ preventScroll: true });
    }

    /**
     * Moves a menu that reaches over the right or the bottom edge back into the window.
     *
     * @param {Element} menu - The arranged menu.
     */
    function updatePosition(menu) {
        const bounds = menu.getBoundingClientRect();
        const maximumLeft = globalThis.innerWidth - bounds.width - WINDOW_MARGIN_PIXELS;
        const maximumTop = globalThis.innerHeight - bounds.height - WINDOW_MARGIN_PIXELS;

        menu.style.left = `${Math.max(WINDOW_MARGIN_PIXELS, Math.min(bounds.left, maximumLeft))}px`;
        menu.style.top = `${Math.max(WINDOW_MARGIN_PIXELS, Math.min(bounds.top, maximumTop))}px`;
    }

    // Register the plugin; it installs into every designer the page creates.
    globalThis.G4DesignerPlugins?.register({
        name: PLUGIN_NAME,

        /**
         * Installs the plugin into a designer's configuration.
         *
         * @param {Object} configuration - The designer configuration, before the designer is created.
         * @returns {G4ContextMenuSession} The session of that designer.
         */
        install(configuration) {
            const session = new G4ContextMenuSession();
            const extensions = configuration.extensions ?? [];
            const previousMenu = extensions.findLast((extension) => extension.contextMenu)?.contextMenu;

            // Listen in on the menu, next to what the configuration already has.
            configuration.extensions = [...extensions, { contextMenu: newContextMenuExtension(session, previousMenu) }];

            return session;
        }
    });
})();
