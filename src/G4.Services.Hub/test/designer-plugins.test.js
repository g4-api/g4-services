/**
 * Dependency-free `node --test` suite for the disabled steps, the copy and paste, and the context menu designer
 * plugins, and for the `<vendor>:options` capabilities contract they rely on.
 *
 * The Hub serves these files as plain browser scripts. Instead of changing their module format, this suite runs them
 * in one `node:vm` context in the order the canvas page loads them, with small stand-ins for the page, the designer
 * bundle and the Hub connection, and drives each plugin through the designer extensions it installs.
 *
 * Run it from the repository root with Node.js 18 or later; no package install is needed:
 *
 * ```bash
 * node --test src/G4.Services.Hub/test/designer-plugins.test.js
 * ```
 */
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { describe, it } = require('node:test');
const vm = require('node:vm');

// The scripts under test, in the order the canvas page loads them.
const CONTENT_DIRECTORY = path.join(__dirname, '..', 'wwwroot');
const SCRIPT_PATHS = [
    'js/utilities.js',
    'js/validators.js',
    'components/g4-designer-plugins/g4-designer-plugins.js',
    'components/g4-disabled-steps/g4-disabled-steps.js',
    'components/g4-copy-paste/g4-copy-paste.js',
    'components/g4-context-menu/g4-context-menu.js',
    'js/state-machine.js'
];

// The capabilities block that marks a step, or its automation entry, as disabled.
const DISABLED_CAPABILITIES = { 'sqd:options': { disabled: true } };

// The notice shown when a step does not belong where it was pasted.
const REFUSED_PLACE_PATTERN = /cannot be pasted here/;

/**
 * Stands in for one page element: the members the context menu plugin reads and writes, and no more.
 */
class FakeElement {
    /**
     * Creates the element.
     *
     * @param {string} className - The element's classes, separated by spaces.
     * @param {string} text - The element's text.
     */
    constructor(className = '', text = '') {
        const classNames = new Set(className.split(' ').filter(Boolean));

        this.children = [];
        this.classList = {
            add: (name) => classNames.add(name),
            contains: (name) => classNames.has(name),
            toggle: (name, isSet) => (isSet ? classNames.add(name) : classNames.delete(name))
        };
        this.dataset = {};
        this.listeners = {};
        this.style = {};
        this.textContent = text;
    }

    /** Keeps the listener, so a test can raise the event. */
    addEventListener(type, listener) {
        this.listeners[type] = listener;
    }

    /** Adds the elements at the end. */
    append(...elements) {
        this.children.push(...elements);
    }

    /** Does nothing: the stand-in page has no focus. */
    focus() {}

    /** Reports a menu that reaches over the right and the bottom edge of the stand-in window. */
    getBoundingClientRect() {
        return { height: 100, left: 750, top: 550, width: 200 };
    }

    /** Replaces the element's content. */
    replaceChildren(...elements) {
        this.children = elements;
    }
}

// The suite and test callbacks stay inline, because `node:test` reads each test's name and body as one unit.
describe('Utilities.getVendorOptions', () => {
    it('returns every vendor block, and nothing of the generic keys', () => {
        const { getVendorOptions } = startPage();
        const capabilities = { 'acme:options': { color: 'red' }, displayName: 'Click', ...DISABLED_CAPABILITIES };

        assert.deepEqual(
            convertToPlain(getVendorOptions(capabilities)),
            { 'acme:options': { color: 'red' }, ...DISABLED_CAPABILITIES });
    });

    it('returns undefined without vendor blocks, so no empty object is written', () => {
        const { getVendorOptions } = startPage();

        assert.equal(getVendorOptions({ displayName: 'Click' }), undefined);
        assert.equal(getVendorOptions(undefined), undefined);
    });

    it('returns copies, so editing a step never changes a built automation', () => {
        const { getVendorOptions } = startPage();
        const capabilities = structuredClone(DISABLED_CAPABILITIES);
        const vendorOptions = getVendorOptions(capabilities);

        capabilities['sqd:options'].disabled = false;

        assert.equal(vendorOptions['sqd:options'].disabled, true);
    });
});

describe('Disabled steps plugin', () => {
    it('sets the flag, and leaves no trace of it when the step is enabled again', () => {
        const { clickMenuItem, definition } = startPage();
        const [action] = definition.sequence[0].sequence[0].sequence;

        clickMenuItem(action, 'Disable');
        assert.deepEqual(convertToPlain(action.capabilities), DISABLED_CAPABILITIES);

        clickMenuItem(action, 'Enable');
        assert.deepEqual(convertToPlain(action.capabilities), {});
    });

    it('keeps the other options of the designer block and the other capabilities', () => {
        const { clickMenuItem, definition } = startPage();
        const [action] = definition.sequence[0].sequence[0].sequence;

        action.capabilities = { isBase64Encoded: true, 'sqd:options': { note: 'keep' } };
        clickMenuItem(action, 'Disable');
        clickMenuItem(action, 'Enable');

        assert.deepEqual(
            convertToPlain(action.capabilities),
            { isBase64Encoded: true, 'sqd:options': { note: 'keep' } });
    });

    it('offers neither Enable nor Disable inside a disabled region, or while the designer is read-only', () => {
        const { definition, getMenuLabels, state } = startPage();
        const [job] = definition.sequence[0].sequence;
        const [action] = job.sequence;

        job.capabilities = structuredClone(DISABLED_CAPABILITIES);
        assert.ok(getMenuLabels(action).includes('Region is off'));
        assert.equal(getMenuLabels(action).includes('Disable'), false);

        job.capabilities = {};
        state.isReadonly = true;
        assert.deepEqual(convertToPlain(getMenuLabels(action)), ['Copy']);
    });

    it('sends a run without its disabled entries, at every depth, and keeps the given automation', async () => {
        const { connection, invokedCalls } = startPage();
        const automation = newAutomation([
            newRule('Keep'),
            newRule('Drop', { capabilities: DISABLED_CAPABILITIES }),
            newRule('Switch', {
                branches: {
                    False: [newRule('Drop', { capabilities: DISABLED_CAPABILITIES })],
                    True: [newRule('Keep')]
                }
            }),
            newRule('Content', {
                transformers: [newRule('Drop', { capabilities: DISABLED_CAPABILITIES }), newRule('Keep')]
            })
        ]);
        const automationText = JSON.stringify(automation);

        await connection.invoke('StartAutomation', automation);

        const [{ methodArguments: [sentAutomation] }] = invokedCalls;
        const { rules } = sentAutomation.stages[0].jobs[0];

        assert.equal(JSON.stringify(sentAutomation).includes('Drop'), false);
        assert.deepEqual(convertToPlain(rules.map((rule) => rule.pluginName)), ['Keep', 'Switch', 'Content']);
        assert.equal(rules[1].branches.False.length, 0);
        assert.equal(JSON.stringify(automation), automationText);
    });

    it('removes a container that holds only disabled entries, and keeps one that was already empty', async () => {
        const { connection, invokedCalls } = startPage();
        const automation = newAutomation([
            newRule('InvokeInputActions', { rules: [newRule('AddPause', { capabilities: DISABLED_CAPABILITIES })] }),
            newRule('Keep')
        ]);

        automation.stages[0].jobs.push(
            { reference: { name: 'Emptied' }, rules: [newRule('Drop', { capabilities: DISABLED_CAPABILITIES })] },
            { reference: { name: 'Already empty' }, rules: [] });

        await connection.invoke('StartAutomation', automation);

        const { jobs } = invokedCalls[0].methodArguments[0].stages[0];

        assert.deepEqual(convertToPlain(jobs.map((job) => job.reference.name)), ['Job', 'Already empty']);
        assert.deepEqual(convertToPlain(jobs[0].rules.map((rule) => rule.pluginName)), ['Keep']);
    });

    it('keeps "$type" the first member of a Parallel entry, where the engine reads it', async () => {
        const { connection, invokedCalls } = startPage();
        const automation = newAutomation([newRule('Keep')]);

        automation.stages = [{ $type: 'Parallel', maxParallel: 0, stages: automation.stages }];
        await connection.invoke('StartAutomation', automation);

        assert.equal(Object.keys(invokedCalls[0].methodArguments[0].stages[0])[0], '$type');
    });

    it('refuses a run with nothing left, and sends nothing', async () => {
        const { connection, invokedCalls } = startPage();
        const automation = newAutomation([newRule('Drop', { capabilities: DISABLED_CAPABILITIES })]);

        // The error comes from the sandbox, so it is matched by its message, not by its class.
        await assert.rejects(
            connection.invoke('StartAutomation', automation),
            { message: 'Nothing to run: every step is disabled.' });
        assert.equal(invokedCalls.length, 0);
    });

    it('passes every other Hub call through unchanged', async () => {
        const { connection, invokedCalls } = startPage();

        await connection.invoke('SendHeartbeat', 1);

        assert.deepEqual(convertToPlain(invokedCalls), [{ methodArguments: [1], methodName: 'SendHeartbeat' }]);
    });
});

describe('Copy and paste plugin', () => {
    it('pastes an exact copy with new ids after the step, and selects it', async () => {
        const { clickMenuItem, definition, state } = startPage();
        const [stage] = definition.sequence;
        const [job] = stage.sequence;

        job.sequence[0].capabilities = structuredClone(DISABLED_CAPABILITIES);
        await clickMenuItem(job, 'Copy');
        await clickMenuItem(job, 'Paste after');

        const [, copy] = stage.sequence;

        assert.equal(stage.sequence.length, 2);
        assert.notEqual(copy.id, job.id);
        assert.notEqual(copy.sequence[0].id, job.sequence[0].id);
        assert.deepEqual(convertToPlain(copy.sequence[0].capabilities), DISABLED_CAPABILITIES);
        assert.equal(state.selectedStepId, copy.id);
        assert.deepEqual(state.insertedStepIds, [copy.id]);
    });

    it('pastes inside a region as its first step, and pushes the others down', async () => {
        const { clickMenuItem, definition, getMenuLabels } = startPage();
        const [job] = definition.sequence[0].sequence;
        const [action] = job.sequence;

        await clickMenuItem(action, 'Copy');
        await clickMenuItem(job, 'Paste inside');

        assert.deepEqual(convertToPlain(job.sequence.map((step) => step.name)), ['Click', 'Click', 'Loop']);
        assert.notEqual(job.sequence[0].id, action.id);
        assert.equal(job.sequence[1].id, action.id);
        assert.equal(getMenuLabels(action).includes('Paste inside'), false);
    });

    it('offers one place per branch of a switch', async () => {
        const { clickMenuItem, definition, getMenuLabels } = startPage();
        const { sequence } = definition.sequence[0].sequence[0];
        const condition = newStep('Condition', {
            branches: { False: [], True: [newStep('First', { componentType: 'task', pluginName: 'InvokeClick' })] },
            componentType: 'switch',
            pluginName: 'SetCondition'
        });

        sequence.push(condition);
        assert.deepEqual(
            convertToPlain(getMenuLabels(condition).filter((label) => label.startsWith('Paste'))),
            ['Paste in False', 'Paste in True', 'Paste after']);

        await clickMenuItem(sequence[0], 'Copy');
        await clickMenuItem(condition, 'Paste in True');
        assert.deepEqual(convertToPlain(condition.branches.True.map((step) => step.name)), ['Click', 'First']);
    });

    it('takes Ctrl+V inside the selected region, or after it when the copy does not belong inside', () => {
        const { definition, pressPaste, state } = startPage();
        const [stage] = definition.sequence;
        const [job] = stage.sequence;
        const otherJob = { ...structuredClone(job), id: 'other-job-id' };

        state.selectedStepId = job.id;
        pressPaste([job.sequence[0]]);
        assert.deepEqual(convertToPlain(job.sequence.map((step) => step.name)), ['Click', 'Click', 'Loop']);

        state.selectedStepId = job.id;
        pressPaste([otherJob]);
        assert.equal(job.sequence.length, 3);
        assert.equal(stage.sequence.length, 2);
    });

    it('takes Ctrl+V after the region the copy was made of, never inside it', () => {
        const { definition, pressPaste, state } = startPage();
        const { sequence } = definition.sequence[0].sequence[0];
        const [, loop] = sequence;

        state.selectedStepId = loop.id;
        pressPaste([loop]);

        assert.equal(loop.sequence.length, 0);
        assert.deepEqual(convertToPlain(sequence.map((step) => step.name)), ['Click', 'Loop', 'Loop']);
    });

    it('duplicates the selected step with Ctrl+D, also on a keyboard without Latin letters', () => {
        const { definition, pressKey, state } = startPage();
        const { sequence } = definition.sequence[0].sequence[0];

        state.clipboardText = 'mine';
        state.selectedStepId = sequence[0].id;
        pressKey({ code: 'KeyD', ctrlKey: true, key: 'd' });
        pressKey({ code: 'KeyD', ctrlKey: true, key: '\u05d2' });

        assert.deepEqual(convertToPlain(sequence.map((step) => step.name)), ['Click', 'Click', 'Click', 'Loop']);
        assert.equal(new Set(sequence.map((step) => step.id)).size, sequence.length);
        assert.equal(state.clipboardText, 'mine');
    });

    it('leaves every other key alone, and duplicates nothing while the key repeats or a run is on', () => {
        const { definition, pressKey, state } = startPage();
        const { sequence } = definition.sequence[0].sequence[0];

        state.selectedStepId = sequence[0].id;
        pressKey({ code: 'KeyD', key: 'd' });
        pressKey({ code: 'KeyD', ctrlKey: true, key: 'e' });
        pressKey({ code: 'KeyD', ctrlKey: true, key: 'D', shiftKey: true });
        pressKey({ code: 'KeyD', ctrlKey: true, key: 'd', repeat: true });
        state.isReadonly = true;
        pressKey({ code: 'KeyD', ctrlKey: true, key: 'd' });

        assert.equal(sequence.length, 2);
    });

    it("turns on the designer's own Duplicate, unless the page decides about it", () => {
        const decide = () => false;

        assert.equal(startPage().configuration.steps.isDuplicable(), true);
        assert.equal(startPage({ steps: { isDuplicable: decide } }).configuration.steps.isDuplicable, decide);
    });

    it('refuses a place the placement rules do not allow, and leaves the automation as it was', async () => {
        const { clickMenuItem, definition, state } = startPage();
        const [stage] = definition.sequence;
        const [action] = stage.sequence[0].sequence;

        await clickMenuItem(action, 'Copy');
        await clickMenuItem(stage, 'Paste after');

        assert.equal(definition.sequence.length, 1);
        assert.deepEqual(state.insertedStepIds, []);
        assert.match(state.noticeText, REFUSED_PLACE_PATTERN);
    });

    it('ignores clipboard text that holds no designer steps', async () => {
        const { clickMenuItem, definition, state } = startPage();
        const { sequence } = definition.sequence[0].sequence[0];
        const texts = [
            '',
            'plain text',
            'null',
            '{"g4ClipboardType":"sqd-steps"}',
            '{"g4ClipboardType":"sqd-steps","steps":[]}',
            '{"g4ClipboardType":"sqd-steps","steps":[{"name":"No type"}]}',
            '{"steps":[{"componentType":"task"}]}'
        ];

        for (const text of texts) {
            state.clipboardText = text;
            await clickMenuItem(sequence[0], 'Paste after');
        }

        assert.equal(sequence.length, 2);
        assert.equal(state.noticeText, undefined);
    });
});

describe('Context menu plugin', () => {
    it('arranges the items as a header, a bar, the paste places, and the rest', () => {
        const { definition, openMenu } = startPage();
        const [job] = definition.sequence[0].sequence;
        const labels = ['Select', 'Copy', 'Paste inside', 'Paste after', 'Disable', 'Delete', 'Duplicate', 'Reset view'];
        const { header, sections } = openMenu(job, labels);

        assert.deepEqual(header, ['Job', 'Job']);
        assert.deepEqual(sections, [
            ['Copy', 'Duplicate', 'Disable', 'Delete'],
            ['Paste inside', 'Paste after'],
            ['Select', 'Reset view']
        ]);
    });

    it('keeps an item it does not know, and leaves out the parts without items', () => {
        const { definition, openMenu } = startPage();
        const { sections } = openMenu(definition.sequence[0], ['Copy', 'Open the report']);

        assert.deepEqual(sections, [['Copy'], ['Open the report']]);
    });

    it('arranges the menu of the empty canvas, which has no header', () => {
        const { openMenu } = startPage();
        const { header, sections } = openMenu(null, ['Paste', 'Reset view']);

        assert.equal(header, null);
        assert.deepEqual(sections, [['Paste'], ['Reset view']]);
    });

    it('moves the menu back into the window', () => {
        const { definition, openMenu } = startPage();
        const { menu } = openMenu(definition.sequence[0], ['Copy']);

        assert.deepEqual({ ...menu.style }, { left: '592px', top: '492px' });
    });

    it('runs nothing when the right button is released over an item', () => {
        const { definition, openMenu } = startPage();
        const { menu } = openMenu(definition.sequence[0], ['Copy']);
        const getIsStopped = (button) => {
            let isStopped = false;

            menu.listeners.mouseup({
                button,
                stopPropagation: () => {
                    isStopped = true;
                }
            });

            return isStopped;
        };

        assert.equal(getIsStopped(2), true);
        assert.equal(getIsStopped(0), false);
    });
});

/**
 * Converts a value of the sandbox to a plain value of this process.
 *
 * @remarks
 * Compute-only. Objects of the `node:vm` context have other prototypes, which a strict comparison would reject.
 *
 * @param {unknown} value - The value to convert.
 * @returns {unknown} The same content as plain objects.
 */
function convertToPlain(value) {
    return JSON.parse(JSON.stringify(value));
}

/**
 * Creates an automation with one Stage and one Job, as the designer client builds it.
 *
 * @param {Array<Object>} rules - The rules of the Job.
 * @returns {Object} The automation.
 */
function newAutomation(rules) {
    return {
        stages: [{ jobs: [{ reference: { name: 'Job' }, rules }], reference: { name: 'Stage' } }]
    };
}

/**
 * Creates one rule of an automation.
 *
 * @param {string} pluginName - The rule's plugin, which the assertions look for.
 * @param {Object} members - More members of the rule, such as its capabilities or child rules.
 * @returns {Object} The rule.
 */
function newRule(pluginName, members = {}) {
    return { $type: 'Action', pluginName, ...members };
}

/**
 * Creates one designer step.
 *
 * @param {string} name - The step's name, which also makes its id.
 * @param {Object} members - The step's other members, such as its plugin and its child steps.
 * @returns {Object} The step.
 */
function newStep(name, members) {
    return {
        capabilities: {},
        componentType: 'container',
        id: `${name}-id`,
        name,
        pluginType: 'Action',
        type: 'step',
        ...members
    };
}

/**
 * Runs the scripts in a page stand-in, creates a designer, and returns what a test drives and observes.
 *
 * @remarks
 * Every call starts a new page, so no test sees another test's designer, connection, or clipboard.
 *
 * @param {Object} configuration - The designer configuration of the page, which the plugins extend.
 * @returns {Object} The designer's definition and configuration, the menu and keyboard access, the Hub
 *     connection with the calls it received, the vendor options helper, and the observed state.
 */
function startPage(configuration = {}) {
    const invokedCalls = [];
    const state = { clipboardText: '', insertedStepIds: [], isReadonly: false };
    let nextId = 0;

    // Stand in for the automation on the canvas: a Stage, a Job, an action, and an empty loop.
    const action = newStep('Click', { componentType: 'task', pluginName: 'InvokeClick' });
    const loop = newStep('Loop', { pluginName: 'InvokeForLoop', sequence: [] });
    const job = newStep('Job', { pluginName: 'G4™ Job', pluginType: 'Container', sequence: [action, loop] });
    const stage = newStep('Stage', { pluginName: 'G4™ Stage', pluginType: 'Container', sequence: [job] });
    const definition = { sequence: [stage] };

    // Find the steps from the top of the automation down to a step, the step included.
    const getStepPath = (stepId, sequence = definition.sequence) => {
        for (const step of sequence) {
            const stepPath = step.id === stepId ? [] : getStepPath(stepId, step.sequence ?? []);

            if (stepPath) {
                return [step, ...stepPath];
            }
        }

        return null;
    };
    const getParentSequence = (stepId) => getStepPath(stepId).at(-2)?.sequence ?? definition.sequence;

    // Stand in for the page elements: every step is in view, and a notice keeps its text.
    const bounds = { bottom: 1, left: 0, right: 1, top: 0 };
    const pageListeners = {};
    const pageDocument = {
        addEventListener: (type, listener) => {
            pageListeners[type] = listener;
        },
        body: {
            append: (element) => {
                state.noticeText = element.textContent;
            }
        },
        createElement: () => Object.assign(new FakeElement(), { remove: () => undefined }),
        getSelection: () => null,
        querySelector: (selector) => {
            return /^\.?g4-/.test(selector) ? null : { getBoundingClientRect: () => bounds };
        }
    };

    // Keep the plugin's page watcher, so a test can add a menu to the page.
    let onPageChange = null;
    class FakeMutationObserver {
        constructor(callback) {
            onPageChange = callback;
        }

        observe() {}
    }

    // Stand in for the designer bundle; its create keeps the configuration the plugins extended.
    const designer = {
        getDefinition: () => definition,
        getSelectedStepId: () => state.selectedStepId ?? null,
        getStepParents: (step) => getStepPath(step.id),
        getWalker: () => ({
            getParentSequence: (_, stepId) => ({
                parentSequence: getParentSequence(stepId),
                step: getStepPath(stepId).at(-1)
            })
        }),
        isReadonly: () => state.isReadonly,
        selectStepById: (stepId) => {
            state.selectedStepId = stepId;
        },
        updateRootComponent: () => undefined
    };
    const connection = {
        invoke: async (methodName, ...methodArguments) => {
            invokedCalls.push({ methodArguments, methodName });
        }
    };
    const context = vm.createContext({
        _connection: connection,
        console,
        document: pageDocument,
        Element: FakeElement,
        innerHeight: 600,
        innerWidth: 800,
        MutationObserver: FakeMutationObserver,
        navigator: {
            clipboard: {
                readText: async () => state.clipboardText,
                writeText: async (text) => {
                    state.clipboardText = text;
                }
            },
            platform: 'Win32'
        },
        sequentialWorkflowDesigner: {
            Designer: { create: () => designer },
            Dom: { svg: () => new FakeElement() },
            Uid: {
                next: () => {
                    nextId += 1;

                    return `new-id-${nextId}`;
                }
            }
        },
        setTimeout: () => undefined,
        structuredClone
    });

    // Load the scripts; a trailing expression hands back the class the sandbox declares.
    for (const scriptPath of SCRIPT_PATHS) {
        const script = fs.readFileSync(path.join(CONTENT_DIRECTORY, scriptPath), 'utf8');

        vm.runInContext(script, context, { filename: scriptPath });
    }

    const pageUtilities = vm.runInContext('Utilities', context);

    // Create the designer the way the page does, then connect the menu to the action handler.
    context.sequentialWorkflowDesigner.Designer.create({}, definition, configuration);

    const handlerContext = {
        notifyStepInserted: (stepId) => state.insertedStepIds.push(stepId),
        notifyStepMoved: () => undefined
    };
    const customActionApi = {
        trigger: (actionToRun, step, sequence) => {
            configuration.customActionHandler(actionToRun, step, sequence, handlerContext);
        }
    };
    const { contextMenu } = configuration.extensions.findLast((extension) => extension.contextMenu);
    const itemsProvider = contextMenu.createItemsProvider(customActionApi);
    const getMenuItems = (step) => itemsProvider.getItems(step, getParentSequence(step.id), definition);

    // Raise a page event on the canvas, where no text field has the focus.
    const raisePageEvent = (type, members) => {
        pageListeners[type]({ composedPath: () => [pageDocument.body], preventDefault: () => undefined, ...members });
    };

    // Open a menu with the given items, as the designer adds it to the page, and read what became of it.
    const openMenu = (step, labels) => {
        const menu = new FakeElement('sqd-context-menu');
        const header = step === null ? null : new FakeElement('sqd-context-menu-group', step.name);
        const elements = labels.map((label) => new FakeElement('sqd-context-menu-item', label));
        const getItemLabel = (item) => item.children[1].textContent;

        menu.append(...[header, ...elements].filter(Boolean));
        itemsProvider.getItems(step, definition.sequence, definition);
        onPageChange([{ addedNodes: [menu] }]);

        // The plugin adds its sections after the designer's own elements, which a real page moves into them.
        const sections = menu.children
            .slice(labels.length + (header ? 1 : 0))
            .map((section) => section.children.map(getItemLabel));

        return { header: header?.children.slice(1).map((text) => text.textContent) ?? null, menu, sections };
    };

    return {
        clickMenuItem: (step, label) => getMenuItems(step).find((item) => item.label === label).callback(),
        configuration,
        connection,
        definition,
        getMenuLabels: (step) => getMenuItems(step).map((item) => item.label),
        getVendorOptions: (capabilities) => pageUtilities.getVendorOptions(capabilities),
        invokedCalls,
        openMenu,
        pressKey: (members) => raisePageEvent('keydown', members),
        pressPaste: (steps) => {
            const text = JSON.stringify({ g4ClipboardType: 'sqd-steps', steps });

            raisePageEvent('paste', { clipboardData: { getData: () => text } });
        },
        state
    };
}
