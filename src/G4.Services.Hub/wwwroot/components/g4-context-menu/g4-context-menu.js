/*
 * G4(TM) context menu: a G4 designer plugin (see components/g4-designer-plugins).
 *
 * Gives the designer's right-click menu its look: a header with the step's name and kind, a bar of icon
 * buttons (Copy, Duplicate, Disable, Delete), then the paste places, then everything else (such as
 * opening and leaving a template). It adds the keyboard (arrows, Enter, Escape) and keeps the menu inside
 * the window.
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

    // Icons of the step kinds and of Enable, drawn as lines on a 24 by 24 grid.
    const LINE_ICON_PATHS = {
        action: 'M13 2L4 14h7l-1 8l9-12h-7z',
        container: 'M4 12a8 8 0 0 1 14-5l2 2M20 4v5h-5M20 12a8 8 0 0 1-14 5l-2-2M4 20v-5h5',
        enable: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18M8 12l3 3l5-6',
        job: 'M9 3h6v6H9zM3 15h6v6H3zM15 15h6v6h-6zM12 9v3M6 15v-3h12v3',
        parallel: 'M4 4h6v16H4zM14 4h6v16h-6z',
        stage: 'M12 3l9 5l-9 5l-9-5zM3 12l9 5l9-5M3 16l9 5l9-5',
        switch: 'M6 3v18M6 12h8a4 4 0 0 0 4-4V4M15 7l3-3l3 3'
    };

    // Icons of the menu's items and of a template, drawn as filled shapes on a 640 by 640 grid and embedded
    // here for this plugin only.
    const SOLID_ICON_PATHS = {
        copy: 'M480 400L288 400C279.2 400 272 392.8 272 384L272 128C272 119.2 279.2 112 288 112L421.5 112C425.7 112 '
            + '429.8 113.7 432.8 116.7L491.3 175.2C494.3 178.2 496 182.3 496 186.5L496 384C496 392.8 488.8 400 480 '
            + '400zM288 448L480 448C515.3 448 544 419.3 544 384L544 186.5C544 169.5 537.3 153.2 525.3 141.2L466.7 '
            + '82.7C454.7 70.7 438.5 64 421.5 64L288 64C252.7 64 224 92.7 224 128L224 384C224 419.3 252.7 448 288 '
            + '448zM160 192C124.7 192 96 220.7 96 256L96 512C96 547.3 124.7 576 160 576L352 576C387.3 576 416 547.3 '
            + '416 512L416 496L368 496L368 512C368 520.8 360.8 528 352 528L160 528C151.2 528 144 520.8 144 512L144 '
            + '256C144 247.2 151.2 240 160 240L176 240L176 192L160 192z',
        delete: 'M232.7 69.9C237.1 56.8 249.3 48 263.1 48L377 48C390.8 48 403 56.8 407.4 69.9L416 96L512 96C529.7 96 '
            + '544 110.3 544 128C544 145.7 529.7 160 512 160L128 160C110.3 160 96 145.7 96 128C96 110.3 110.3 96 128 '
            + '96L224 96L232.7 69.9zM128 208L512 208L512 512C512 547.3 483.3 576 448 576L192 576C156.7 576 128 547.3 '
            + '128 512L128 208zM216 272C202.7 272 192 282.7 192 296L192 488C192 501.3 202.7 512 216 512C229.3 512 240 '
            + '501.3 240 488L240 296C240 282.7 229.3 272 216 272zM320 272C306.7 272 296 282.7 296 296L296 488C296 '
            + '501.3 306.7 512 320 512C333.3 512 344 501.3 344 488L344 296C344 282.7 333.3 272 320 272zM424 272C410.7 '
            + '272 400 282.7 400 296L400 488C400 501.3 410.7 512 424 512C437.3 512 448 501.3 448 488L448 296C448 '
            + '282.7 437.3 272 424 272z',
        disable: 'M431.2 476.5L163.5 208.8C141.1 240.2 128 278.6 128 320C128 426 214 512 320 512C361.5 512 399.9 '
            + '498.9 431.2 476.5zM476.5 431.2C498.9 399.8 512 361.4 512 320C512 214 426 128 320 128C278.5 128 240.1 '
            + '141.1 208.8 163.5L476.5 431.2zM64 320C64 178.6 178.6 64 320 64C461.4 64 576 178.6 576 320C576 461.4 '
            + '461.4 576 320 576C178.6 576 64 461.4 64 320z',
        duplicate: 'M352 512L128 512L128 288L176 288L176 224L128 224C92.7 224 64 252.7 64 288L64 512C64 547.3 92.7 '
            + '576 128 576L352 576C387.3 576 416 547.3 416 512L416 464L352 464L352 512zM288 416L512 416C547.3 416 576 '
            + '387.3 576 352L576 128C576 92.7 547.3 64 512 64L288 64C252.7 64 224 92.7 224 128L224 352C224 387.3 '
            + '252.7 416 288 416z',
        paste: 'M128 64C92.7 64 64 92.7 64 128L64 448C64 483.3 92.7 512 128 512L240 512L240 288C240 226.1 290.1 176 '
            + '352 176L416 176L416 128C416 92.7 387.3 64 352 64L128 64zM312 176L168 176C154.7 176 144 165.3 144 '
            + '152C144 138.7 154.7 128 168 128L312 128C325.3 128 336 138.7 336 152C336 165.3 325.3 176 312 176zM352 '
            + '224C316.7 224 288 252.7 288 288L288 512C288 547.3 316.7 576 352 576L512 576C547.3 576 576 547.3 576 '
            + '512L576 346.5C576 329.5 569.3 313.2 557.3 301.2L498.8 242.7C486.8 230.7 470.5 224 453.5 224L352 224z',
        resetView: 'M128 96C110.3 96 96 110.3 96 128L96 224C96 241.7 110.3 256 128 256C145.7 256 160 241.7 160 '
            + '224L160 160L224 160C241.7 160 256 145.7 256 128C256 110.3 241.7 96 224 96L128 96zM160 416C160 398.3 '
            + '145.7 384 128 384C110.3 384 96 398.3 96 416L96 512C96 529.7 110.3 544 128 544L224 544C241.7 544 256 '
            + '529.7 256 512C256 494.3 241.7 480 224 480L160 480L160 416zM416 96C398.3 96 384 110.3 384 128C384 145.7 '
            + '398.3 160 416 160L480 160L480 224C480 241.7 494.3 256 512 256C529.7 256 544 241.7 544 224L544 128C544 '
            + '110.3 529.7 96 512 96L416 96zM544 416C544 398.3 529.7 384 512 384C494.3 384 480 398.3 480 416L480 '
            + '480L416 480C398.3 480 384 494.3 384 512C384 529.7 398.3 544 416 544L512 544C529.7 544 544 529.7 544 '
            + '512L544 416z',
        select: 'M541.9 139.5C546.4 127.7 543.6 114.3 534.7 105.4C525.8 96.5 512.4 93.6 500.6 98.2L84.6 258.2C71.9 '
            + '263 63.7 275.2 64 288.7C64.3 302.2 73.1 314.1 85.9 318.3L262.7 377.2L321.6 554C325.9 566.8 337.7 575.6 '
            + '351.2 575.9C364.7 576.2 376.9 568 381.8 555.4L541.8 139.4z',
        template: 'M128 512L512 512C547.3 512 576 483.3 576 448L576 208C576 172.7 547.3 144 512 144L362.7 144C355.8 '
            + '144 349 141.8 343.5 137.6L305.1 108.8C294 100.5 280.5 96 266.7 96L128 96C92.7 96 64 124.7 64 160L64 '
            + '448C64 483.3 92.7 512 128 512z',
        templateLink: 'M354.4 83.8C359.4 71.8 371.1 64 384 64L544 64C561.7 64 576 78.3 576 96L576 256C576 268.9 '
            + '568.2 280.6 556.2 285.6C544.2 290.6 530.5 287.8 521.3 278.7L464 221.3L310.6 374.6C298.1 387.1 277.8 '
            + '387.1 265.3 374.6C252.8 362.1 252.8 341.8 265.3 329.3L418.7 176L361.4 118.6C352.2 109.4 349.5 95.7 '
            + '354.5 83.7zM64 240C64 195.8 99.8 160 144 160L224 160C241.7 160 256 174.3 256 192C256 209.7 241.7 224 '
            + '224 224L144 224C135.2 224 128 231.2 128 240L128 496C128 504.8 135.2 512 144 512L400 512C408.8 512 416 '
            + '504.8 416 496L416 416C416 398.3 430.3 384 448 384C465.7 384 480 398.3 480 416L480 496C480 540.2 444.2 '
            + '576 400 576L144 576C99.8 576 64 540.2 64 496L64 240z'
    };

    // The items this plugin knows, by their text. The bar shows its buttons in this order.
    const KNOWN_ITEMS = new Map([
        ['Copy', { iconName: 'copy', sectionName: 'tools', shortcutKey: 'C' }],
        ['Duplicate', { iconName: 'duplicate', sectionName: 'tools', shortcutKey: 'D' }],
        ['Disable', { iconName: 'disable', sectionName: 'tools' }],
        ['Enable', { iconName: 'enable', sectionName: 'tools' }],
        ['Region is off', { iconName: 'disable', sectionName: 'tools' }],
        ['Delete', { iconName: 'delete', sectionName: 'tools', shortcut: 'Del' }],
        ['Paste after', { iconName: 'paste', sectionName: 'paste' }],
        ['Open template', { iconName: 'templateLink', sectionName: 'more', shortcut: 'Enter' }],
        ['Leave template', { iconName: 'templateLink', sectionName: 'more', shortcut: 'Esc' }],
        ['Select', { iconName: 'select', sectionName: 'more' }],
        ['Unselect', { iconName: 'select', sectionName: 'more' }],
        ['Reset view', { iconName: 'resetView', sectionName: 'more' }]
    ]);

    // Every other paste item: "Paste", "Paste inside", and "Paste in <branch>".
    const PASTE_LABEL_PATTERN = /^Paste( in.*)?$/;
    const PASTE_ITEM = { iconName: 'paste', sectionName: 'paste' };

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

    // A step whose plugin is a template (see Utilities.setTemplateSource), whatever its component type.
    const TEMPLATE_KIND = { iconName: 'template', label: 'Template' };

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
     * @remarks
     * An icon is either a filled shape or a line drawing, each on a grid of its own; the styles tell them
     * apart by the icon's class.
     *
     * @param {string} iconName - The icon's name in SOLID_ICON_PATHS or in LINE_ICON_PATHS.
     * @returns {SVGSVGElement} The icon.
     */
    function newIcon(iconName) {
        const { Dom } = globalThis.sequentialWorkflowDesigner;
        const isSolid = Object.hasOwn(SOLID_ICON_PATHS, iconName);
        const styleName = isSolid ? 'solid' : 'line';
        const icon = Dom.svg('svg', {
            'aria-hidden': 'true',
            class: `${COMPONENT_NAME}__icon ${COMPONENT_NAME}__icon--${styleName}`,
            viewBox: isSolid ? '0 0 640 640' : '0 0 24 24'
        });

        icon.append(Dom.svg('path', { d: isSolid ? SOLID_ICON_PATHS[iconName] : LINE_ICON_PATHS[iconName] }));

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
        const stepKind = NAMED_KINDS[step.pluginName] ?? COMPONENT_KINDS[step.componentType] ?? ACTION_KIND;
        const kind = Utilities.testTemplateSource(step) ? TEMPLATE_KIND : stepKind;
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
