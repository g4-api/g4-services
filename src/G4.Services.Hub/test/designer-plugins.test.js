/**
 * Dependency-free `node --test` suite for the disabled steps, the copy and paste, the template folders, the
 * interrupting steps, and the context menu designer plugins, and for the `<vendor>:options` capabilities contract
 * they rely on.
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
    'components/g4-template-folders/g4-template-folders.js',
    'components/g4-interrupting-steps/g4-interrupting-steps.js',
    'components/g4-context-menu/g4-context-menu.js',
    'js/state-machine.js'
];

// The capabilities block that marks a step, or its automation entry, as disabled.
const DISABLED_CAPABILITIES = { 'sqd:options': { disabled: true } };

// The notice shown when a step does not belong where it was pasted.
const REFUSED_PLACE_PATTERN = /cannot be pasted here/;

// The capabilities block that marks a step, or its automation entry, as a template.
const TEMPLATE_CAPABILITIES = { 'sqd:options': { source: 'template' } };

// The notice shown when the canvas takes no steps, as while a template is open.
const READ_ONLY_PATTERN = /read-only/;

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

    /** Tells whether the element is, or holds, another element. */
    contains(element) {
        return element === this || this.children.some((child) => child.contains?.(element) === true);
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
        // The page's own rule still answers, although the template folders plugin asks it through its own.
        const decide = () => false;

        assert.equal(startPage().configuration.steps.isDuplicable(), true);
        assert.equal(startPage({ steps: { isDuplicable: decide } }).configuration.steps.isDuplicable(), false);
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

describe('Utilities.setTemplateSource', () => {
    it('marks a step of a template, in any letter case of the source, and keeps its other options', () => {
        const { setTemplateSource, testTemplateSource } = startPage();
        const capabilities = structuredClone(DISABLED_CAPABILITIES);

        setTemplateSource(capabilities, { source: 'Template' });

        assert.deepEqual(convertToPlain(capabilities), { 'sqd:options': { disabled: true, source: 'template' } });
        assert.equal(testTemplateSource({ capabilities }), true);
    });

    it('takes a saved mark off a step whose plugin is not a template, and leaves no empty block', () => {
        const { setTemplateSource, testTemplateSource } = startPage();
        const capabilities = structuredClone(TEMPLATE_CAPABILITIES);

        setTemplateSource(capabilities, { source: 'Code' });

        assert.deepEqual(convertToPlain(capabilities), {});
        assert.equal(testTemplateSource({ capabilities }), false);
    });

    it('keeps the saved mark when the plugin has no manifest', () => {
        const { setTemplateSource } = startPage();
        const capabilities = structuredClone(TEMPLATE_CAPABILITIES);

        setTemplateSource(capabilities, undefined);

        assert.deepEqual(convertToPlain(capabilities), TEMPLATE_CAPABILITIES);
    });

    it('is written by the step factory, so a step from the toolbox carries the mark', () => {
        const { newG4Step } = startPage();
        const templateStep = newG4Step({ key: 'Login', pluginType: 'Action', source: 'Template' }, 'Login');
        const codeStep = newG4Step({ key: 'Click', pluginType: 'Action', source: 'Code' }, 'Click');

        assert.deepEqual(convertToPlain(templateStep.capabilities), TEMPLATE_CAPABILITIES);
        assert.deepEqual(convertToPlain(codeStep.capabilities), {});
    });
});

describe('Template folders plugin', () => {
    it('offers Open template only on a template, and opens it with the Hub\'s rules as hidden steps', async () => {
        const { addTemplateStep, clickMenuItem, definition, getMenuLabels, state } = startPage();
        const [job] = definition.sequence[0].sequence;
        const template = addTemplateStep('Login', [newRule('InvokeClick'), newRule('SendKeys')]);

        assert.equal(getMenuLabels(job.sequence[0]).includes('Open template'), false);
        assert.equal(getMenuLabels(template).includes('Open template'), true);

        await clickMenuItem(template, 'Open template');

        assert.deepEqual(convertToPlain(state.folderPath), [template.id]);
        assert.deepEqual(template.sequence.map((step) => step.pluginName), ['InvokeClick', 'SendKeys']);
        assert.equal(Object.keys(template).includes('sequence'), false);
        assert.equal(JSON.stringify(definition).includes('SendKeys'), false);
        assert.equal(state.selectedStepId, template.id);
    });

    it('makes the canvas read-only while a template is open, and gives it back on leaving', async () => {
        const { addTemplateStep, clickMenuItem, configuration, getMenuLabels, pressPaste, state } = startPage();
        const template = addTemplateStep('Login', [newRule('InvokeClick')]);
        const ruleNames = [
            'canDeleteStep', 'canInsertStep', 'canMoveStep', 'isDeletable', 'isDraggable', 'isDuplicable'
        ];
        const getAnswers = () => ruleNames.map((ruleName) => configuration.steps[ruleName]());

        assert.deepEqual(getAnswers(), [true, true, true, true, true, true]);

        await clickMenuItem(template, 'Open template');

        const [innerStep] = template.sequence;

        assert.deepEqual(getAnswers(), [false, false, false, false, false, false]);
        assert.equal(configuration.placeholder.canCreate(), false);
        assert.deepEqual(convertToPlain(getMenuLabels(innerStep)), ['Copy', 'Leave template']);

        // A paste is refused like any other change.
        state.selectedStepId = innerStep.id;
        pressPaste([newStep('Copied', { componentType: 'task', pluginName: 'InvokeClick' })]);

        assert.match(state.noticeText, READ_ONLY_PATTERN);
        assert.equal(template.sequence.length, 1);

        clickMenuItem(innerStep, 'Leave template');

        assert.deepEqual(convertToPlain(state.folderPath), []);
        assert.equal('sequence' in template, false);
        assert.deepEqual(getAnswers(), [true, true, true, true, true, true]);
        assert.equal(configuration.placeholder.canCreate(), true);
    });

    it('opens a template inside a template, and refuses one that holds itself', async () => {
        const { addTemplateStep, clickMenuItem, pressKey, state } = startPage();
        const innerTemplates = { Inner: [newRule('InvokeClick')] };
        const template = addTemplateStep('Login', [newRule('Inner'), newRule('Login')], innerTemplates);

        await clickMenuItem(template, 'Open template');

        const [innerTemplate, sameTemplate] = template.sequence;

        await clickMenuItem(innerTemplate, 'Open template');

        assert.deepEqual(convertToPlain(state.folderPath), [template.id, innerTemplate.id]);

        // Escape goes up one level.
        pressKey({ key: 'Escape' });

        assert.deepEqual(convertToPlain(state.folderPath), [template.id]);

        await clickMenuItem(sameTemplate, 'Open template');

        assert.match(state.noticeText, /contains itself/);
        assert.deepEqual(convertToPlain(state.folderPath), [template.id]);
    });

    it('opens the selected template with Enter, and says so when the Hub does not have it', async () => {
        const { addTemplateStep, pressKey, state } = startPage();
        const template = addTemplateStep('Login', [newRule('InvokeClick')]);
        const missingTemplate = addTemplateStep('Removed', null);

        state.selectedStepId = template.id;
        pressKey({ key: 'Enter' });
        await waitForPage();

        assert.deepEqual(convertToPlain(state.folderPath), [template.id]);

        pressKey({ key: 'Escape' });
        state.selectedStepId = missingTemplate.id;
        pressKey({ key: 'Enter' });
        await waitForPage();

        assert.match(state.noticeText, /no template named 'Removed'/);
        assert.deepEqual(convertToPlain(state.folderPath), []);
    });

    it('opens no template during a run, and a run or a new automation closes the open one', async () => {
        const { addTemplateStep, clickMenuItem, getMenuLabels, raiseDesignerEvent, state } = startPage();
        const template = addTemplateStep('Login', [newRule('InvokeClick')]);

        await clickMenuItem(template, 'Open template');
        state.isReadonly = true;
        raiseDesignerEvent('onIsReadonlyChanged', true);

        assert.deepEqual(convertToPlain(state.folderPath), []);
        assert.equal('sequence' in template, false);
        assert.equal(getMenuLabels(template).includes('Open template'), false);

        state.isReadonly = false;
        await clickMenuItem(template, 'Open template');
        raiseDesignerEvent('onDefinitionChanged', { changeType: 8 });

        assert.deepEqual(convertToPlain(state.folderPath), []);
        assert.equal(getMenuLabels(template).includes('Leave template'), false);
    });

    it('draws a button on a template step only, and a click on it opens the template', () => {
        const { addTemplateStep, definition, wrapStepView } = startPage();
        const template = addTemplateStep('Login', []);
        const [action] = definition.sequence[0].sequence[0].sequence;
        const actionView = wrapStepView(action);
        const templateView = wrapStepView(template);
        const [button] = templateView.g.children;

        assert.equal(actionView.g.children.length, 0);
        assert.equal(actionView.resolveClick({ element: actionView.g }), true);
        assert.equal(templateView.resolveClick({ element: templateView.g }), true);
        assert.deepEqual(convertToPlain(templateView.resolveClick({ element: button }).action), {
            type: 'g4-template-folders:open'
        });
    });
});

describe('Interrupting steps plugin', () => {
    it('draws no line out of a step whose manifest interrupts, and marks the step', () => {
        const { wrapFlowStepView } = startPage();
        const stop = newStep('Stop', { componentType: 'task', context: { interrupt: true }, pluginName: 'StopFlow' });
        const { classNames, output, view } = wrapFlowStepView(stop, true);

        assert.equal(view.hasOutput, false);
        assert.equal(output.isRemoved, true);
        assert.deepEqual(classNames, ['g4-interrupting-steps--interrupting']);
    });

    it('leaves a step alone when its manifest does not interrupt, or has another value', () => {
        const { wrapFlowStepView } = startPage();
        const contexts = [undefined, {}, { interrupt: false }, { interrupt: 'true' }];

        for (const context of contexts) {
            const step = newStep('Click', { componentType: 'task', context, pluginName: 'InvokeClick' });
            const { classNames, output, view } = wrapFlowStepView(step, true);

            assert.equal(view.hasOutput, true);
            assert.equal(output.isRemoved, false);
            assert.deepEqual(classNames, []);
        }
    });

    it('dims a step no line reaches, and draws no line out of it either', () => {
        const { wrapFlowStepView } = startPage();
        const step = newStep('After', { componentType: 'task', pluginName: 'InvokeClick' });
        const { classNames, output, view } = wrapFlowStepView(step, false);

        assert.equal(view.hasOutput, false);
        assert.equal(output.isRemoved, true);
        assert.deepEqual(classNames, ['g4-interrupting-steps--unreachable']);
    });

    it('keeps a Stage, a Job and a Parallel container connected, whatever their steps do', () => {
        const { wrapFlowStepView } = startPage();
        const regions = [
            newStep('Stage', { pluginName: 'G4™ Stage' }),
            newStep('Job', { pluginName: 'G4™ Job' }),
            newStep('Parallel', { pluginName: 'G4™ Parallel', type: 'parallel' })
        ];

        for (const region of regions) {
            const { classNames, view } = wrapFlowStepView(region, true, false);

            assert.equal(view.hasOutput, true);
            assert.deepEqual(classNames, []);
        }
    });

    it('lets the flow pass a disabled step, even when the step would interrupt', () => {
        const { wrapFlowStepView } = startPage();
        const stop = newStep('Stop', {
            capabilities: DISABLED_CAPABILITIES,
            componentType: 'task',
            context: { interrupt: true },
            pluginName: 'StopFlow'
        });
        const loop = newStep('Loop', { capabilities: DISABLED_CAPABILITIES, pluginName: 'InvokeForLoop' });
        const stopResult = wrapFlowStepView(stop, true);
        const loopResult = wrapFlowStepView(loop, true, false);

        assert.equal(stopResult.view.hasOutput, true);
        assert.equal(stopResult.output.isRemoved, false);
        assert.deepEqual(stopResult.classNames, []);
        assert.equal(loopResult.view.hasOutput, true);
    });

    it('keeps the open button of a template step, which the wrapper before it draws', () => {
        const { addTemplateStep, wrapFlowStepView } = startPage();
        const template = addTemplateStep('Login', [newRule('InvokeClick')]);
        const { view } = wrapFlowStepView(template, true);

        assert.equal(view.hasOutput, true);
        assert.equal(view.g.children.length, 1);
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

    it('names a template in the header, and lists opening and leaving it with the rest', () => {
        const { addTemplateStep, openMenu } = startPage();
        const template = addTemplateStep('Login', []);
        const { header, sections } = openMenu(template, ['Copy', 'Open template', 'Leave template', 'Select']);

        assert.deepEqual(header, ['Login', 'Template']);
        assert.deepEqual(sections, [['Copy'], ['Open template', 'Leave template', 'Select']]);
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
    const state = { clipboardText: '', folderPath: [], insertedStepIds: [], isReadonly: false };
    const templates = {};
    const designerListeners = { onDefinitionChanged: [], onIsReadonlyChanged: [] };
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
            pageListeners[type] = [...pageListeners[type] ?? [], listener];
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
        state: {
            onDefinitionChanged: { subscribe: (listener) => designerListeners.onDefinitionChanged.push(listener) },
            onIsReadonlyChanged: { subscribe: (listener) => designerListeners.onIsReadonlyChanged.push(listener) }
        },
        updateRootComponent: () => undefined
    };

    // Stand in for the Hub client: it returns the template a test registered, or none.
    const client = {
        getTemplate: async (key) => (templates[key] ? { key, rules: templates[key] } : null)
    };

    // Stand in for the page's rule converter: a template's rule becomes a step that carries the mark.
    const newRuleStep = (rule) => newStep(rule.pluginName, {
        capabilities: rule.pluginName in templates ? structuredClone(TEMPLATE_CAPABILITIES) : {},
        componentType: 'task',
        id: `${rule.pluginName}-step-${nextId += 1}`,
        pluginName: rule.pluginName
    });
    const connection = {
        invoke: async (methodName, ...methodArguments) => {
            invokedCalls.push({ methodArguments, methodName });
        }
    };
    const context = vm.createContext({
        _client: client,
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
        newRuleStep,
        sequentialWorkflowDesigner: {
            ClickCommandType: { triggerCustomAction: 4 },
            DefinitionChangeType: { rootReplaced: 8 },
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

    const pageStateMachineSteps = vm.runInContext('StateMachineSteps', context);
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
    // Draw the plugins' own parts of the page, as the designer does, with the folder path a test reads.
    const designerApi = {
        pathBar: {
            setFolderPath: (folderPath) => {
                state.folderPath = folderPath;
            }
        }
    };

    configuration.extensions
        .flatMap((extension) => extension.uiComponents ?? [])
        .forEach((component) => component.create(new FakeElement(), designerApi));

    const { contextMenu } = configuration.extensions.findLast((extension) => extension.contextMenu);
    const viewWrapper = configuration.extensions
        .findLast((extension) => extension.stepComponentViewWrapper)
        .stepComponentViewWrapper;
    const itemsProvider = contextMenu.createItemsProvider(customActionApi);
    const getMenuItems = (step) => itemsProvider.getItems(step, getParentSequence(step.id), definition);

    // Raise a page event on the canvas, where no text field has the focus.
    const raisePageEvent = (type, members) => {
        const event = { composedPath: () => [pageDocument.body], preventDefault: () => undefined, ...members };

        pageListeners[type].forEach((listener) => listener(event));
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
        addTemplateStep: (name, rules, innerTemplates = {}) => {
            const template = newStep(name, {
                capabilities: structuredClone(TEMPLATE_CAPABILITIES),
                componentType: 'task',
                pluginName: name
            });

            // Register the template's rules with the Hub stand-in; null stands for a template the Hub lacks.
            Object.assign(templates, innerTemplates, rules === null ? {} : { [name]: rules });
            job.sequence.push(template);

            return template;
        },
        clickMenuItem: (step, label) => getMenuItems(step).find((item) => item.label === label).callback(),
        configuration,
        connection,
        definition,
        getMenuLabels: (step) => getMenuItems(step).map((item) => item.label),
        getVendorOptions: (capabilities) => pageUtilities.getVendorOptions(capabilities),
        invokedCalls,
        newG4Step: (manifest, pluginName) => pageStateMachineSteps.newG4Step(manifest, pluginName),
        openMenu,
        pressKey: (members) => raisePageEvent('keydown', members),
        raiseDesignerEvent: (name, value) => designerListeners[name].forEach((listener) => listener(value)),
        setTemplateSource: (capabilities, manifest) => pageUtilities.setTemplateSource(capabilities, manifest),
        testTemplateSource: (entry) => pageUtilities.testTemplateSource(entry),
        wrapStepView: (step) => viewWrapper.wrap(
            { g: new FakeElement(), height: 40, resolveClick: () => true, width: 120 },
            { parentSequence: getParentSequence(step.id), step }),
        wrapFlowStepView: (step, isInputConnected, hasOutput = true) => {
            // Stand in for the line the designer draws out of a step, and keep the classes the wrapper adds.
            const output = { isRemoved: false, remove: () => { output.isRemoved = true; } };
            const classNames = [];
            const group = Object.assign(new FakeElement(), { querySelector: () => output });

            group.classList.add = (name) => classNames.push(name);

            // A step a test made on its own sits in no sequence of the canvas.
            const parentSequence = getStepPath(step.id) ? getParentSequence(step.id) : [];
            const view = viewWrapper.wrap(
                { g: group, hasOutput, height: 40, resolveClick: () => true, width: 120 },
                { isInputConnected, parentSequence, step });

            return { classNames, output, view };
        },
        pressPaste: (steps) => {
            const text = JSON.stringify({ g4ClipboardType: 'sqd-steps', steps });

            raisePageEvent('paste', { clipboardData: { getData: () => text } });
        },
        state
    };
}

/**
 * Waits until the page stand-in finished what a key press started, such as reading a template.
 *
 * @returns {Promise<void>} Resolves after every pending promise of the page ran.
 */
function waitForPage() {
    return new Promise((resolve) => {
        setImmediate(resolve);
    });
}
