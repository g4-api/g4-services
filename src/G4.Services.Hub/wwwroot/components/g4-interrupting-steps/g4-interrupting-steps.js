/*
 * G4(TM) interrupting steps: a G4 designer plugin (see components/g4-designer-plugins).
 *
 * Shows on the canvas where a flow ends early. A step whose plugin ends the flow, such as Stop Flow, Stop
 * Automation or Close Browser, is drawn without a line out of it, and the steps after it are drawn apart
 * from the flow and dimmed, because the run never reaches them.
 *
 * Contract:
 * - A step interrupts when its plugin manifest says so: context.integration.sequentialWorkflow.interrupt
 *   is true. The page copies that block to step.context, so the plugin reads step.context.interrupt and
 *   never the manifest. A manifest without the value does not interrupt.
 * - The end of the line stops at the Job. A Stage, a Job and a Parallel container always continue to the
 *   step after them, whatever their steps do, because the next Job or Stage may run on its own driver.
 * - Inside a Job the designer carries the end of the line by itself: a loop whose last step interrupts
 *   has no line out, and a condition has one for as long as one of its branches has.
 * - A disabled step does not run (see components/g4-disabled-steps), so it never interrupts.
 * - Drawing only. Nothing is blocked: a step can still be dropped, moved or pasted after an interrupting
 *   step, and the saved automation is not changed.
 * - Uses only what the designer bundle exports and the designer's configuration: the
 *   stepComponentViewWrapper designer extension, added to the one the configuration already has. It never
 *   edits js/canvas.umd.js or js/canvas.js.
 */
(() => {
    'use strict';

    // Component name: the CSS block name of the marks the plugin puts on a step's group.
    const COMPONENT_NAME = 'g4-interrupting-steps';

    // Plugin name: how the plugin host names the plugin in its reports.
    const PLUGIN_NAME = 'interrupting-steps';

    // The designer's own vendor block in a step's capabilities, which holds the disabled flag.
    const DESIGNER_OPTIONS_KEY = 'sqd:options';

    // Plugin names of the regions the end of the line never passes: the flow continues after them.
    const FLOW_REGION_PLUGIN_NAMES = new Set(['G4™ Stage', 'G4™ Job']);

    // Step type of the Parallel container, which continues after its lanes like a Stage or a Job.
    const PARALLEL_STEP_TYPE = 'parallel';

    // Selector of the line the designer draws out of a step, as a direct child of the step's group.
    const OUTPUT_SELECTOR = ':scope > .sqd-output';

    // Class of a step that ends the flow.
    const INTERRUPTING_CLASS_NAME = `${COMPONENT_NAME}--interrupting`;

    // Class of a step the flow never reaches, which the styles dim.
    const UNREACHABLE_CLASS_NAME = `${COMPONENT_NAME}--unreachable`;

    /**
     * Creates the designer extension that draws the end of the line.
     *
     * @remarks
     * Compute-only factory. The designer takes one view wrapper, the last one, so this one first lets the
     * wrapper the configuration already had do its part. The designer creates the views of a sequence in
     * order and tells each step whether a line reaches it, so one pass over a step is enough: what the
     * wrapper answers for a step is what the next step is told.
     *
     * @param {Object | undefined} previousWrapper - The view wrapper the configuration had.
     * @returns {{ wrap: Function }} The view wrapper.
     */
    function newViewWrapper(previousWrapper) {
        return {
            wrap(view, stepContext) {
                const stepView = previousWrapper?.wrap(view, stepContext) ?? view;
                const { step } = stepContext;

                // A Stage, a Job and a Parallel container always continue, so the end of the line stays inside them.
                if (testFlowRegion(step)) {
                    stepView.hasOutput = true;

                    return stepView;
                }

                // A step no line reaches is drawn apart and dimmed, and no line leaves it either.
                if (stepContext.isInputConnected === false) {
                    stepView.g.classList.add(UNREACHABLE_CLASS_NAME);
                    removeOutput(stepView);

                    return stepView;
                }

                // A disabled step is left out of the run, so the flow passes it whatever it holds.
                if (testDisabled(step)) {
                    stepView.hasOutput = true;

                    return stepView;
                }

                // A step that ends the flow has no line out, which is what the next step is told.
                if (testInterrupting(step)) {
                    stepView.g.classList.add(INTERRUPTING_CLASS_NAME);
                    removeOutput(stepView);
                }

                return stepView;
            }
        };
    }

    /**
     * Removes the line out of a step and tells the designer the step has none.
     *
     * @remarks
     * Mutates the step's view. The designer draws the line between two steps only when the first one has
     * an output, so clearing the flag is what keeps the next step apart; removing the element takes away
     * the short line the step draws by itself.
     *
     * @param {Object} stepView - The step's view.
     */
    function removeOutput(stepView) {
        stepView.hasOutput = false;
        stepView.g.querySelector(OUTPUT_SELECTOR)?.remove();
    }

    /**
     * Tests whether a step carries the disabled flag itself.
     *
     * @remarks
     * Compute-only. Reads the same flag as components/g4-disabled-steps, so the two plugins never disagree.
     *
     * @param {Object} step - The step.
     * @returns {boolean} True when the step is disabled.
     */
    function testDisabled(step) {
        return step?.capabilities?.[DESIGNER_OPTIONS_KEY]?.disabled === true;
    }

    /**
     * Tests whether a step is a region the flow always continues after.
     *
     * @remarks
     * Compute-only.
     *
     * @param {Object} step - The step.
     * @returns {boolean} True for a Stage, a Job and a Parallel container.
     */
    function testFlowRegion(step) {
        return FLOW_REGION_PLUGIN_NAMES.has(step?.pluginName) || step?.type === PARALLEL_STEP_TYPE;
    }

    /**
     * Tests whether the plugin of a step ends the flow.
     *
     * @remarks
     * Compute-only. Only the value true counts, so a manifest without the value, or with any other value,
     * does not interrupt.
     *
     * @param {Object} step - The step.
     * @returns {boolean} True when the step's manifest marks it as interrupting.
     */
    function testInterrupting(step) {
        return step?.context?.interrupt === true;
    }

    // Register the plugin; it installs into every designer the page creates.
    globalThis.G4DesignerPlugins?.register({
        name: PLUGIN_NAME,

        /**
         * Installs the plugin into a designer's configuration.
         *
         * @param {Object} configuration - The designer configuration, before the designer is created.
         */
        install(configuration) {
            const extensions = configuration.extensions ?? [];
            const previousWrapper = extensions
                .findLast((extension) => extension.stepComponentViewWrapper)
                ?.stepComponentViewWrapper;

            // Add the wrapper next to what the configuration already has.
            configuration.extensions = [...extensions, {
                stepComponentViewWrapper: newViewWrapper(previousWrapper)
            }];
        }
    });
})();
