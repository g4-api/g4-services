/**
 * Creates a new field container with a labeled input and a hint icon.
 *
 * @param {string} id               - The unique identifier for the input field. This should match the `id` of the corresponding input element.
 * @param {string} labelDisplayName - The display text for the label associated with the input field.
 * @param {string} hintText         - The hint text to display when the hint icon is clicked.
 * 
 * @returns {HTMLDivElement} The created `div` element containing the labeled input and hint icon.
 */
const newFieldContainer = (id, labelDisplayName, hintText) => {
    /**
     * Toggles a hint text element inside a specified container.
     * If the hint text element already exists, it is removed. Otherwise, a new one is created and added.
     *
     * @param {HTMLElement} hintContainer - The parent container where the hint text will be toggled.
     * @param {string}      hintText      - The text to display inside the hint element.
     */
    const switchHint = (hintContainer, hintText) => {
        // Escape the ID of the container to ensure it can be safely used in a CSS selector.
        const escapedId = CSS.escape(hintContainer.id);

        // Query for an existing hint text element within the hintContainer.
        let hintElement = document.querySelector(`#${escapedId} > div.sqd-help-text`);

        // If the hint text element already exists, remove it and exit the function.
        if (hintElement) {
            hintElement.remove();
            return;
        }

        // Create a new hint text element if it doesn't already exist.
        hintElement = document.createElement('div');
        hintElement.classList.add('sqd-help-text'); // Add the 'sqd-help-text' class for styling.
        hintElement.innerHTML = hintText;           // Set the provided hint text as the content.

        // Append the newly created hint text element to the hintContainer.
        hintContainer.appendChild(hintElement);
    };

    // Create a new `div` element to serve as the container for the label and hint icon
    const titleContainer = document.createElement('div');
    const labelContainer = document.createElement('div');
    const hintContainer = document.createElement('div');
    const controllerContainer = document.createElement('div');

    // Set the data-g4-role attribute to 'field' for the field container
    titleContainer.dataset.g4Role = 'field';
    titleContainer.id = `${id}-field`;

    // Set the data-g4-role attribute to 'label' for the label container
    labelContainer.dataset.g4Role = 'label';
    labelContainer.id = `${id}-label`;

    // Set the data-g4-role and id attributes to for the hint container
    hintContainer.dataset.g4Role = 'hint';
    hintContainer.id = `${id}-hint`;

    // Set data-g4-role attribute to 'controller' for the controller container
    controllerContainer.dataset.g4Role = 'controller';
    controllerContainer.id = `${id}-controller`;

    // Create a new `label` element
    const labelElement = document.createElement('span');
    labelElement.classList.add('sqd-label--with-help-icon');

    // Create a new `span` element to serve as the hint icon
    const iconElement = document.createElement('span');
    iconElement.id = `${id}-icon`;
    iconElement.classList.add('sqd-help-icon-container');
    iconElement.tabIndex = 0;
    iconElement.title = 'More Information';
    iconElement.setAttribute('role', 'img');
    iconElement.setAttribute('aria-label', 'More Information');

    /**
     * Replace the initially created empty `label` element with a more complex structure
     * using `outerHTML`. This includes the label text and a hint icon with an SVG.
     *
     * Note:
     * - `for` attribute links the label to the input element with the corresponding `id`.
     * - The `sqd-help-icon-container` is interactive, indicated by `tabindex="0"`, allowing keyboard navigation.
     * - `role="img"` and `title` provide accessibility enhancements.
     */
    const labelText = `<span class="label-text">${labelDisplayName}</span></label>`;
    const svg = `
        <svg viewBox="0 -960 960 960" class="sqd-help-icon" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
            <path d="M419-334q1-87 20.5-129t65.5-76q39-31 57.5-61.109T581-666q0-39-25.5-64.5T486-756q-46 0-75 26t-43 67l-120-52q27-74 87-120.5T485.756-882q109.228 0 168.236 62.148Q713-757.703 713-669q0 60-21 105.5T625-478q-46 40-57 65.5T557-334H419Zm66.788 282Q447-52 420-79t-27-65.496q0-38.495 26.92-65.5Q446.841-237 485.92-237 525-237 552-209.996q27 27.005 27 65.5Q579-106 551.788-79q-27.213 27-66 27Z"></path>
        </svg>`;

    labelElement.insertAdjacentHTML('beforeend', labelText);
    iconElement.insertAdjacentHTML('beforeend', svg);

    // Add event listener to the icon element to toggle the hint text
    iconElement.addEventListener('click', () => switchHint(hintContainer, hintText));

    // Append the icon, label, and hint elements to the field container
    labelElement.appendChild(iconElement);
    labelContainer.appendChild(labelElement);
    titleContainer.appendChild(labelContainer);
    titleContainer.appendChild(hintContainer);
    titleContainer.appendChild(controllerContainer);

    // Return the fully constructed `titleContainer` div
    return titleContainer;
};

/**
 * Creates a new unlabeled field container with a controller for the G4 Automation Sequence.
 *
 * This function generates a structured HTML `div` element that serves as a container for
 * automation fields. It includes a controller sub-container, which is designated by the
 * `data-g4-role="controller"` attribute. The main container is marked with `data-g4-role="field"`.
 *
 * @param {string} id   - A unique identifier used to assign IDs to the field and controller containers.
 * @param {string} role - The role of the container
 * 
 * @returns {HTMLDivElement} - The constructed field container element containing the controller.
 */
const newUnlabeledFieldContainer = (id, role) => {
    // Create the main field container div element.
    const fieldContainer = document.createElement('div');

    // Create the controller sub-container div element.
    const controllerContainer = document.createElement('div');

    // Set the custom attribute 'data-g4-role' to 'field' for the main container.
    fieldContainer.dataset.g4Role = 'field';

    // Assign a unique ID to the main field container using the provided 'id'.
    fieldContainer.id = `${id}-field`;

    // Set the custom attribute 'data-g4-role' to 'controller' for the controller container.
    controllerContainer.dataset.g4Role = role || 'controller';

    // Assign a unique ID to the controller container using the provided 'id'.
    controllerContainer.id = `${id}-${role || 'controller'}`;

    // Append the controller container as a child of the main field container.
    fieldContainer.appendChild(controllerContainer);

    // Return the fully constructed field container element.
    return fieldContainer;
};

/**
 * Creates a new multiple fields container with a collapsible section for the G4 Automation Sequence.
 *
 * This function generates a structured HTML `details` element that includes a `summary` for the label
 * and a content area containing an unlabeled field container. The resulting structure allows users
 * to expand or collapse the section to view or hide multiple input fields.
 *
 * @param {string} id      - A unique identifier used to assign IDs to the field container and its controller.
 * @param {Object} options - Configuration options for the container.
 * @param {string} options.labelDisplayName - The text to display in the summary section, serving as the label for the container.
 * @param {string} options.hintText         - The tooltip text that appears when hovering over the summary label.
 * @param {string} options.role             - The role of the container.
 * 
 * @returns {HTMLDetailsElement} - The constructed `details` container element containing the summary and field container.
 */
const newMultipleFieldsContainer = (id, options) => {
    // Create the main <details> container element.
    const detailsContainer = document.createElement('details');

    // Check if the container should be open by default and set the 'open' attribute if necessary.
    if (options.isOpen) {
        detailsContainer.setAttribute("open", null)
    }

    // Create the <summary> element that serves as the clickable label.
    const summaryContainer = document.createElement('summary');

    // Create an unlabeled field container using the provided 'id' and 'role'.
    const fieldContainer = newUnlabeledFieldContainer(id, options.role);

    // Set the display text of the summary label.
    summaryContainer.textContent = options.labelDisplayName;

    // Set the tooltip text for the summary label.
    summaryContainer.title = options.hintText;

    // Append the summary and content containers to the main <details> container.
    detailsContainer.appendChild(summaryContainer);
    detailsContainer.appendChild(fieldContainer);

    // Return the fully constructed <details> container.
    return detailsContainer;
};

/**
 * Creates and appends a new Object Array Fields container to the specified parent container.
 *
 * This container includes functionality to add new array items dynamically and initializes
 * existing array items based on provided data objects. Each array item can be removed,
 * and changes are communicated via the provided callback function.
 *
 * @param {string}        id                        - The unique identifier for the container.
 * @param {Object}        options                   - Configuration options for the container.
 * @param {string}        options.labelDisplayName  - The display name for the container label.
 * @param {string}        options.title             - The title attribute for the container, typically used for tooltips.
 * @param {string}        options.role              - The role attribute for the container, used for identifying elements.
 * @param {string}        options.addButtonLabel    - The label for the "Add" button.
 * @param {string}        options.removeButtonLabel - The label for the "Remove" button.
 * @param {Array<Object>} options.dataObjects       - An array of data objects to initialize the container with.
 * @param {string}        [options.groupName]       - The group name used for property normalization.
 * @param {Function}      setCallback - A callback function invoked whenever the container is modified.
 * 
 * @returns {HTMLElement} - The DOM element representing the Object Array Fields container.
 */
const newObjectArrayFieldsContainer = (id, options, setCallback) => {
    /**
     * Creates a new array object container with dynamic properties and a remove button.
     *
     * @param {Object}   dataObject  - The data object containing properties for the array item.
     * @param {number}   index       - The index of the array item.
     * @param {string}   mode        - The mode of the form, e.g., 'NEW' or 'EDIT'.
     * @param {Function} setCallback - A callback function invoked when the array item is modified or removed.
     * 
     * @returns {HTMLElement} - The DOM element representing the array item container.
     */
    const newArrayObject = (dataObject, index, mode, setCallback) => {
        // Generate a unique key based on the index.
        const indexKey = `${index}`;

        // Create a container for the array item with a unique identifier and label.
        const arrayContainer = newMultipleFieldsContainer(`${id}-${index}`, {
            labelDisplayName: `${options.itemLabel} ${index}`,
            role: "array-item-container"
        });

        // Select the sub-container designated for array item properties.
        const itemContainer = arrayContainer.querySelector(`[data-g4-role="array-item-container"]`);

        // Select the summary element to position the remove button.
        const summaryContainer = arrayContainer.querySelector('summary');

        // Retrieve all property keys from the data object.
        const keys = Object.keys(dataObject);

        // Create and configure the remove button.
        const buttonController = document.createElement('button');
        buttonController.type = 'button';
        buttonController.textContent = `${options.removeButtonLabel}`;
        buttonController.style = "margin-top: 1em;";

        // Add an event listener to handle the removal of the array item.
        buttonController.addEventListener('click', () => {
            arrayContainer.remove();
            setCallback({
                [indexKey]: null
            });
        });

        // Create a container for the remove button and append the button to it.
        const buttonContainer = document.createElement('div');
        buttonContainer.classList.add('sqd-button--with-text');
        buttonContainer.appendChild(buttonController);

        // Insert the remove button container after the summary element.
        summaryContainer.after(buttonContainer);

        // Iterate over each key in the data object to create corresponding property fields.
        for (const key of keys) {
            const property = dataObject[key];
            const propertyOptions = {
                groupName: options?.groupName,
                fieldName: key,
                property: property,
                mode: mode
            };
            newArrayProperty(itemContainer, propertyOptions, index, setCallback);
        }

        // Return the fully constructed array item container.
        return arrayContainer;
    };

    /**
     * Creates and appends a new property field within an array item container based on the property type.
     *
     * @param {HTMLElement} container   - The container element where the property field will be appended.
     * @param {Object}      options     - Configuration options for the property field.
     * @param {number}      index       - The index of the array item.
     * @param {Function}    setCallback - A callback function invoked when the property value changes.
     */
    const newArrayProperty = (container, options, index, setCallback) => {
        /**
         * Handles the callback for property value changes, updating the corresponding data structure.
         *
         * @param {*} value - The new value of the property.
         * @param {Function} setCallback - The callback function to update the state.
         */
        const propertyCallback = (value, setCallback) => {
            const data = {};
            const normalizedGroupName = Utilities.convertToCamelCase(options.groupName);
            const indexKey = `${index}`;

            // Initialize the group object if it doesn't exist.
            data[normalizedGroupName] = data[normalizedGroupName] || {};

            // Update the specific field within the group.
            data[normalizedGroupName][options.fieldName] = value;

            // Invoke the callback with the updated data.
            setCallback({
                [indexKey]: data
            });
        };

        // Determine the type of the property and set default values if necessary.
        const type = options.property.type?.toLocaleUpperCase() || 'STRING';
        const label = options.property?.label || 'NameNotAvailable';
        const title = options.property?.title || 'Help text not available';
        const mode = options?.mode || 'NEW';

        // Create the appropriate input field based on the property type.
        switch (type) {
            case 'STRING':
                CustomFields.newStringField(
                    {
                        container: container,
                        initialValue: mode === 'NEW' ? null : options.property.value,
                        isReadonly: false,
                        label: label,
                        title: title
                    },
                    (value) => propertyCallback(value, setCallback)
                );
                break;
            case 'TEXT':
                CustomFields.newTextField(
                    {
                        container: container,
                        initialValue: mode === 'NEW' ? null : options.property.value,
                        isReadonly: false,
                        label: label,
                        title: title
                    },
                    (value) => propertyCallback(value, setCallback)
                );
                break;
            case 'NUMBER':
                CustomFields.newNumberField(
                    {
                        container: container,
                        initialValue: mode === 'NEW' ? null : options.property.value,
                        isReadonly: false,
                        label: label,
                        step: 1,
                        title: title
                    },
                    (value) => propertyCallback(value, setCallback)
                );
                break;
            case 'KEYVALUE':
                CustomFields.newKeyValueField(
                    {
                        container: container,
                        label: label,
                        title: title,
                        initialValue: mode === 'NEW' ? null : options.property.value
                    },
                    (value) => propertyCallback(value, setCallback)
                );
                break;
            case 'ARRAY':
                CustomFields.newArrayField(
                    {
                        container: container,
                        label: label,
                        title: title,
                        initialValue: mode === 'NEW' ? null : options.property.value
                    },
                    (value) => propertyCallback(value, setCallback)
                );
                break;
            case 'DATALIST':
                CustomFields.newDataListField(
                    {
                        container: container,
                        label: label,
                        title: title,
                        initialValue: mode === 'NEW' ? null : options.property.value,
                        itemSource: options.property?.itemSource || []
                    },
                    (value) => propertyCallback(value, setCallback)
                );
                break;
            default:
                console.warn(`Unsupported property type: ${type}`);
                break;
        }
    };

    // Escape the unique identifier to ensure it's safe for use in CSS selectors.
    const escapedId = CSS.escape(id);

    // Set
    const role = options.role || 'container';

    // Create a container with multiple fields using the provided ID, label, title, and role.
    const fieldContainer = newMultipleFieldsContainer(id, {
        labelDisplayName: options.labelDisplayName,
        role: role,
        hintText: options.hintText
    });

    // Select the controller sub-container within the field container using the escaped unique ID.
    const controllerContainer = fieldContainer.querySelector(`#${escapedId}-${role}`);

    // Select the summary element to position the add button appropriately.
    const summaryContainer = fieldContainer.querySelector('summary');

    // Create and configure the "Add" button.
    const buttonController = document.createElement('button');
    buttonController.type = 'button';
    buttonController.textContent = `${options.addButtonLabel}`;
    buttonController.style = "margin-top: 1em;";

    // Add an event listener to handle the addition of new array items.
    buttonController.addEventListener('click', () => {
        // Retrieve the schema for a new array item from the first data object.
        const schema = options?.dataObjects[0];

        // Determine the index for the new array item based on the current number of children.
        const index = controllerContainer.children.length;

        // Create a new array object container in 'NEW' mode.
        const arrayContainer = newArrayObject(schema, index, 'NEW', setCallback);

        // Append the newly created array container to the controller container.
        controllerContainer.appendChild(arrayContainer);
    });

    // Create a container for the "Add" button and append the button to it.
    const buttonContainer = document.createElement('div');
    buttonContainer.classList.add('sqd-button--with-text');
    buttonContainer.appendChild(buttonController);

    // Insert the "Add" button container after the summary element.
    summaryContainer.after(buttonContainer);

    // Initialize existing array items based on the provided data objects.
    for (let index = 0; index < options.dataObjects.length; index++) {
        const dataObject = options.dataObjects[index];

        // Create a new array object container in 'ADD' mode for each existing data object.
        const arrayContainer = newArrayObject(dataObject, index, 'ADD', setCallback);

        // Append the array container to the controller container.
        controllerContainer.appendChild(arrayContainer);
    }

    // Return the fully constructed Object Array Fields container for further manipulation if needed.
    return fieldContainer;
}

class CustomG4Fields {
    /**
     * Creates a new authentication field that provides input fields for a G4™ username and password.
     *
     * This method does the following:
     * 1. Generates a unique identifier for the authentication fields.
     * 2. Creates a container with multiple fields (username and password).
     * 3. Inserts string fields for "Username" and "Password," each with an optional initial value.
     * 4. Invokes a callback function whenever the username or password changes.
     *
     * @param {Object}       options                           - Configuration options for the authentication field.
     * @param {HTMLElement} [options.container]                - The DOM element to which this field will be appended.
     * @param {string}       options.label                     - A label identifier for this field container.
     * @param {string}      [options.title]                    - An optional title (tooltip) for the field container.
     * @param {Object}      [options.initialValue]             - An object containing initial settings (e.g., username, password).
     * @param {string}      [options.initialValue.username=''] - Initial username value.
     * @param {string}      [options.initialValue.password=''] - Initial password value.
     * @param {Function}     setCallback                       - A callback function invoked whenever one of the inputs changes.
     *
     * @returns {HTMLElement} The container element that includes the newly created authentication field.
     */
    static newAuthenticationField(options, setCallback) {
        // Generate a unique identifier for the authentication fields.
        const inputId = Utilities.newUid();

        // Escape the unique identifier to ensure it's safe for use in CSS selectors.
        const id = CSS.escape(inputId);

        // Create a container with multiple fields (e.g., username and password) using the provided ID, label, and title.
        const fieldContainer = newMultipleFieldsContainer(inputId, {
            labelDisplayName: options.label,
            role: 'container',
            hintText: G4Branding.getText("Authentication credentials used to verify your identity for accessing {productTm} services.")
        });

        // Select the controller sub-container within the field container using the unique ID.
        const controller = fieldContainer.querySelector(`#${id}-container`);

        // Create a new string input field for the "Username" with an empty initial value or the provided initial username.
        CustomFields.newStringField(
            {
                container: controller,
                initialValue: options.initialValue?.username || '',
                isBase64Enabled: false,
                isReadonly: false,
                label: 'Username',
                title: G4Branding.getText('A valid {productTm} username required for authentication.')
            },
            (value) => {
                // Build an authentication object containing the updated username
                const authentication = {
                    username: value
                };
                // Invoke the main callback function with the updated username
                setCallback(authentication);
            }
        );

        // Create a new string input field for the "Password" with an empty initial value or the provided initial password.
        CustomFields.newStringField(
            {
                container: controller,
                initialValue: options.initialValue?.password || '',
                isBase64Enabled: false,
                isReadonly: false,
                label: 'Password',
                title: G4Branding.getText('A valid {productTm} password required for authentication.')
            },
            (value) => {
                // Build an authentication object containing the updated password
                const authentication = {
                    password: value
                };
                // Invoke the main callback function with the updated password
                setCallback(authentication);
            }
        );

        // Create a new string input field for the "Password" with an empty initial value or the provided initial password.
        CustomFields.newStringField(
            {
                container: controller,
                initialValue: options.initialValue?.token || '',
                isBase64Enabled: false,
                isReadonly: false,
                label: 'Token',
                title: G4Branding.getText('A valid {productTm} license token. This optional token replaces username/password authentication for streamlined access.')
            },
            (value) => {
                // Build an authentication object containing the updated password
                const authentication = {
                    token: value
                };
                // Invoke the main callback function with the updated password
                setCallback(authentication);
            }
        );

        // Append the controller container to the main field container.
        fieldContainer.appendChild(controller);

        // Append the fully constructed field container to the provided parent container in the DOM.
        if (options.container) {
            options.container.appendChild(fieldContainer);
        }

        // Return the field container for further manipulation if needed.
        return options.container ? options.container : fieldContainer;
    }

    /**
     * Creates and configures a new Automation Settings field containing multiple inputs,
     * such as timeouts, parallel execution limits, and response format toggles.
     *
     * @param {Object}       options                  - Configuration options for the Automation Settings field.
     * @param {HTMLElement} [options.container]       - The DOM element to which this field will be appended.
     * @param {string}       options.label            - A label identifier for this field container.
     * @param {string}      [options.title]           - An optional title (tooltip) for the field container.
     * @param {Object}      [options.initialValue={}] - An object containing initial settings values.
     * @param {number}      [options.initialValue.loadTimeout=60000]              - The max time in ms to wait for page loads.
     * @param {number}      [options.initialValue.maxParallel=1]                  - The number of parallel rows to execute.
     * @param {boolean}     [options.initialValue.returnFlatResponse=false]       - If `true`, includes a flattened format in `responseData`.
     * @param {boolean}     [options.initialValue.returnStructuredResponse=false] - If `true`, includes a structured format in `responseTree`.
     * @param {number}      [options.initialValue.searchTimeout=15000]            - The max time in ms to wait for element searches.
     * @param {Function}     setCallback - Callback function invoked whenever field data changes.
     *
     * @returns {HTMLElement} The container element that includes the newly created Automation Settings field.
     */
    static newAutomationSettingsField(options, setCallback) {
        // Generate a unique identifier for the automation settings fields.
        const inputId = Utilities.newUid();

        // Escape the unique identifier to ensure it's safe for use in CSS selectors.
        const id = CSS.escape(inputId);

        // Create a container with multiple fields using the provided ID, label, and title.
        const fieldContainer = newMultipleFieldsContainer(inputId, {
            labelDisplayName: options.label,
            role: 'container',
            hintText: "Configure automation settings for test execution, including timeouts, parallel execution limits, and response formatting options."
        });

        // Select the controller sub-container within the field container using the unique ID.
        const controller = fieldContainer.querySelector(`#${id}-container`);

        // Create a new number input field for the "LoadTimeout".
        // - Default value is 60000 ms if not provided in initialValue.
        // - step is set to 1 to allow integer increments.
        CustomFields.newNumberField(
            {
                container: controller,
                initialValue: options.initialValue?.loadTimeout || 60000,
                isReadonly: false,
                label: 'Load Timeout',
                step: 1,
                title: 'The maximum time (in milliseconds) the driver should wait for a page to load when setting the `IWebDriver.Url` property.',
            },
            (value) => {
                const automationSettings = {
                    loadTimeout: Utilities.convertToInt(value)
                };
                setCallback(automationSettings);
            }
        );

        // Create a new number input field for the "MaxParallel".
        // - Default value is 1 if not provided in initialValue.
        // - Used to limit the number of parallel rows to execute.
        CustomFields.newNumberField(
            {
                container: controller,
                initialValue: options.initialValue?.maxParallel || 1,
                isReadonly: false,
                label: "Max Parallel",
                step: 1,
                title: "The number of parallel rows to execute actions based on `G4DataProvider`."
            },
            (value) => {
                const automationSettings = {
                    maxParallel: Utilities.convertToInt(value)
                };
                setCallback(automationSettings);
            }
        );

        // Create a new switch field for the "ReturnFlatResponse".
        // - Indicates whether a flattened format should be included in `responseData`.
        CustomFields.newSwitchField(
            {
                container: controller,
                initialValue: options.initialValue?.returnFlatResponse || false,
                label: "Return Flat Response",
                title: "Indicates whether to includes a flattened format within the `responseData` field of the response."
            },
            (value) => {
                const automationSettings = {
                    returnFlatResponse: Utilities.convertStringToBool(value)
                };
                setCallback(automationSettings);
            }
        );

        // Create a new switch field for the "ReturnStructuredResponse".
        // - Indicates whether a structured format should be included in `responseTree`.
        CustomFields.newSwitchField(
            {
                container: controller,
                initialValue: options.initialValue?.returnStructuredResponse || false,
                label: "Return Structured Response",
                title: "Indicates whether to includes a structured format within the `responseTree` field of the response."
            },
            (value) => {
                const automationSettings = {
                    returnStructuredResponse: Utilities.convertStringToBool(value)
                };
                setCallback(automationSettings);
            }
        );

        // Create a new number input field for the "SearchTimeout".
        // - Default value is 15000 ms if not provided in initialValue.
        // - step is set to 1 to allow integer increments.
        CustomFields.newNumberField(
            {
                container: controller,
                initialValue: options.initialValue?.searchTimeout || 15000,
                isReadonly: false,
                label: "Search Timeout",
                title: "The maximum time (in milliseconds) to wait for an element to be found during searches.",
                step: 1
            },
            (value) => {
                const automationSettings = {
                    searchTimeout: Utilities.convertToInt(value)
                };
                setCallback(automationSettings);
            }
        );

        // Append the fully constructed field container to the provided parent container in the DOM.
        if (options.container) {
            options.container.appendChild(fieldContainer);
        }

        // Return the field container for further manipulation if needed.
        return options.container ? options.container : fieldContainer;
    }

    /**
     * Creates a new control bar button with specified properties and appends it to the container.
     *
     * This static method generates a control bar button with an SVG icon, sets up necessary
     * attributes and event listeners, and appends it to the designated container in the DOM.
     *
     * @param {Object}      options               - Configuration options for the control bar button.
     * @param {string[]}    options.classList     - Array of CSS classes to add to the button container.
     * @param {HTMLElement} options.container     - The parent container to which the button will be appended.
     * @param {string}      options.icon          - SVG path data for the button icon.
     * @param {string[]}    options.pathClassList - Array of CSS classes to add to the SVG path element.
     * @param {string[]}    options.svgClassList  - Array of CSS classes to add to the SVG element.
     * @param {string}      options.title         - The tooltip text for the button.
     * @param {string}      options.viewBox       - The viewBox attribute for the SVG element.
     * @param {Function}    options.onClick       - The click event handler function for the button.
     * @param {Object}      [options.svgAttributes]- Optional additional attributes for the SVG element.
     * @param {Object}      [options.pathAttributes]- Optional additional attributes for the SVG path element.
     *
     * @returns {HTMLElement} The parent container with the newly added button appended.
     */
    static newControlBarButton(options) {
        // Generate a unique identifier for the automation settings fields.
        const inputId = Utilities.newUid();

        // Escape the unique identifier to ensure it's safe for use in CSS selectors.
        const id = CSS.escape(inputId);

        // Ensure class lists are initialized to avoid undefined errors.
        options.classList = options.classList || [];
        options.pathClassList = options.pathClassList || [];
        options.svgClassList = options.svgClassList || [];

        // Create a container div for the button.
        const buttonContainer = document.createElement("div");
        buttonContainer.id = inputId;
        buttonContainer.classList.add(...options.classList);
        buttonContainer.title = options.title;

        // Create the SVG element for the button icon.
        const svgElement = document.createElement("svg");

        svgElement.innerHTML = options.svgElementHtml ? options.svgElementHtml : svgElement.innerHTML;
        svgElement.classList.add(...options.svgClassList);

        if (!options.svgElementHtml) {
            svgElement.setAttribute('viewBox', options.viewBox);

            // Apply any additional attributes to the SVG element if provided.
            options.svgAttributes = options.svgAttributes || {};
            for (const attribute of Object.keys(options.svgAttributes)) {
                svgElement.setAttribute(attribute, options.svgAttributes[attribute]);
            }

            // Create the path element within the SVG.
            const pathElement = document.createElement("path");
            pathElement.classList.add(...options.pathClassList);
            pathElement.setAttribute('d', options.icon);

            // Apply any additional attributes to the path element if provided.
            options.pathAttributes = options.pathAttributes || {};
            for (const attribute of Object.keys(options.pathAttributes)) {
                pathElement.setAttribute(attribute, options.pathAttributes[attribute]);
            }

            // Append the path element to the SVG.
            svgElement.appendChild(pathElement);
        }

        // Optional: Add an onclick handler to the SVG for debugging purposes.
        // This can be removed or modified as needed.
        svgElement.onclick = () => {
            console.log("clicked");
        };

        // Append the SVG to the button container.
        buttonContainer.appendChild(svgElement);

        // Append the button container to the specified parent container in the DOM.
        if (options.container) {
            // Insert the button at the beginning of the parent container.
            options.container.insertAdjacentHTML('afterbegin', buttonContainer.outerHTML);
        }

        /**
         * Wait for the newly created button element to be present in the DOM,
         * then attach the specified click event handler.
         */
        Utilities.waitForElement(`#${id}`, 5000)
            .then((element) => {
                // Attach the provided onClick handler to the button element.
                element.addEventListener('click', options.onClick);
            })
            .catch((error) => {
                // Log any errors that occur while waiting for the element.
                console.error(`Error waiting for element: ${error.message}`);
            });

        // Return the parent container if provided, otherwise return the button container.
        return options.container ? options.container : buttonContainer;
    }

    // TODO: Add support for dynamic data source values.
    /**
     * Creates a new Data Source field container with multiple subfields for filtering,
     * repository selection, source input, data source type, and capabilities.
     * 
     * This field is designed to allow users to configure how data should be retrieved
     * and filtered in automation or data-driven scenarios.
     *
     * @param {Object}       options                               - Configuration options for the Data Source field.
     * @param {HTMLElement} [options.container]                    - The DOM element to which this field will be appended.
     * @param {string}       options.label                         - A label identifier for this field container.
     * @param {string}      [options.title]                        - An optional title (tooltip) for the field container.
     * @param {Object}      [options.initialValue={}]              - An object containing initial field values.
     * @param {string}      [options.initialValue.filter='']       - The row filter criteria (DataView RowFilter syntax).
     * @param {string}      [options.initialValue.repository='']   - The data container (e.g. DataTable, DataView, List, etc.).
     * @param {string}      [options.initialValue.source='']       - The data source path or connection string.
     * @param {string}      [options.initialValue.type='']         - The data source type (e.g., CSV, XML, JSON).
     * @param {Object}      [options.initialValue.capabilities={}] - Key-value capabilities related to the data source.
     * @param {Function}     setCallback - A callback function invoked whenever one of the subfield values changes.
     *
     * @returns {HTMLElement} The container element that includes the newly created Data Source field.
     */
    static newDataSourceField(options, setCallback) {
        // Generate a unique identifier for the Data Source field.
        const inputId = Utilities.newUid();

        // Escape the unique identifier to ensure it's safe for use in CSS selectors.
        const id = CSS.escape(inputId);

        // Create a main container for the Data Source field using a helper function.
        const fieldContainer = newMultipleFieldsContainer(inputId, {
            labelDisplayName: options.label,
            role: 'container',
            hintText: "Define data input parameters for data-driven scenarios, including filter criteria, repository, source details, data type, and additional capabilities."
        });

        // Select the controller sub-container within the field container using the unique ID.
        const controller = fieldContainer.querySelector(`#${id}-container`);

        /**
         * Create a string input field for the "Filter" property.
         * - Defaults to an empty string if not provided in initialValue.
         * - Displays syntax help for DataView RowFilter usage.
         */
        CustomFields.newStringField(
            {
                container: controller,
                initialValue: options.initialValue?.filter || '',
                isBase64Enabled: false,
                isReadonly: false,
                label: 'Filter',
                title: 'Specifies the row-filtering criteria to select data. For examples on how to filter rows, see ' +
                    '<a href="https://www.csharp-examples.net/dataview-rowfilter" target="_blank">DataView RowFilter Syntax [C#]</a>.'
            },
            (value) => {
                // Build an object containing the updated filter value
                const dataSource = {
                    filter: value
                };
                // Invoke the main callback function with the updated data source
                setCallback(dataSource);
            }
        );

        /**
         * Create a string input field for the "Repository" property.
         * - Defaults to an empty string if not provided in initialValue.
         * - Represents the data container (DataTable, DataView, List, etc.).
         */
        CustomFields.newStringField(
            {
                container: controller,
                initialValue: options.initialValue?.repository || '',
                isBase64Enabled: false,
                isReadonly: false,
                label: 'Repository',
                title: 'Specifies the data container (e.g., DataTable, DataView, or List) used as the data source.'
            },
            (value) => {
                // Build an object containing the updated repository value
                const dataSource = {
                    repository: value
                };

                // Invoke the main callback function with the updated data source
                setCallback(dataSource);
            }
        );

        /**
         * Tests whether a source value is the Base64 encoding of JSON, by the engine's rule:
         * text starting with '[' or '{' is JSON, anything else is Base64 when it decodes to JSON.
         *
         * @param {string} value - The source value.
         * @returns {boolean} True when the value is Base64-encoded JSON.
         */
        const testBase64Source = (value) => {
            const text = (value || '').trim();

            if (text === '' || text.startsWith('[') || text.startsWith('{')) {
                return false;
            }

            try {
                const decoded = Utilities.convertFromBase64(text).replace(/^\uFEFF/, '').trim();

                return decoded.startsWith('[') || decoded.startsWith('{');
            } catch {
                return false;
            }
        };

        /**
         * Create a string input field for the "source" property.
         * - Defaults to an empty string if not provided in initialValue.
         * - May represent a connection string, file path, or URL to locate the repository.
         * - JSON data can be stored as Base64; the engine decodes it before reading the rows.
         */
        CustomFields.newStringField(
            {
                container: controller,
                initialValue: options.initialValue?.source || '',
                isBase64Enabled: true,
                isBase64Encoded: testBase64Source(options.initialValue?.source),
                isReadonly: false,
                label: 'Source',
                title: 'Specifies the connection string, file path, or URL needed to locate the repository. ' +
                    'For a Json data source, it can also be the JSON array of rows itself, or its Base64 encoding.'
            },
            (value) => {
                // Build an object containing the updated source value
                const dataSource = {
                    source: value
                };

                // Invoke the main callback function with the updated data source
                setCallback(dataSource);
            }
        );

        /**
         * Create a data list field for selecting the "Type" of data source.
         * - Defaults to an empty string if not provided in initialValue.
         * - itemSource array is provided with an example for JSON.
         */
        CustomFields.newDataListField(
            {
                container: controller,
                initialValue: options.initialValue?.type || '',
                itemSource: [
                    {
                        name: 'JSON',
                        description: [
                            'Data rows provided is JSON array, with each row represented as JSON object.'
                        ]
                    }
                ],
                label: 'Type',
                title: 'Specifies the format or type of the data source (e.g., CSV, XML, or JSON).'
            },
            (value) => {
                // Build an object containing the updated data source type
                const dataSource = {
                    type: value
                };

                // Invoke the main callback function with the updated data source
                setCallback(dataSource);
            }
        );

        /**
         * Create a key-value field for "Capabilities".
         * - Defaults to an empty object if not provided in initialValue.
         * - Allows specifying additional capabilities or properties for the data source.
         */
        CustomFields.newKeyValueField(
            {
                container: controller,
                initialValue: options.initialValue?.capabilities || {},
                label: 'Capabilities',
                title: 'Specifies additional capabilities or properties for the data source in a key-value format (e.g., enabling caching, custom parameters, etc.).'
            },
            (value) => {
                // Build an object containing the updated capabilities
                const dataSource = {
                    capabilities: value
                };

                // Invoke the main callback function with the updated data source
                setCallback(dataSource);
            }
        );

        // If an external container is provided, append the field container to it
        if (options.container) {
            options.container.appendChild(fieldContainer);
        }

        // Return the parent container holding the Data Source field
        return options.container ? options.container : fieldContainer;
    }

    // TODO: Add descriptions
    /**
     * Creates and renders a Data Collector field group, encompassing inputs for repository, source,
     * type, and capabilities, and wires up callbacks for each sub-field.
     *
     * @static
     * @param {Object} options                             - Configuration options for the Data Collector field.
     * @param {HTMLElement} [options.container]            - Optional parent element to which the field group will be appended.
     * @param {string} options.label                       - Display label for the data collector field group.
     * @param {Object} [options.initialValue]              - Initial values for the fields.
     * @param {string} [options.initialValue.repository]   - Initial repository identifier.
     * @param {string} [options.initialValue.source]       - Initial connection string, file path, or URL.
     * @param {string} [options.initialValue.type]         - Initial data source type (e.g., CSV, JSON).
     * @param {Object} [options.initialValue.capabilities] - Initial key-value map of additional capabilities.
     * @param {Array} [options.itemSource]                 - Array of allowed values for the "Type" data list input.
     * @param {Function} setCallback                       - Callback invoked whenever any sub-field value changes. Receives an object with the updated property.
     * 
     * @returns {HTMLElement} The container element that holds the rendered Data Collector fields.
     */
    static newDataCollectorField(options, setCallback) {
        // Generate a unique identifier for the Data Source field.
        const inputId = Utilities.newUid();

        // Escape the unique identifier to ensure it's safe for use in CSS selectors.
        const id = CSS.escape(inputId);

        // Create a main container for the Data Source field using a helper function.
        const fieldContainer = newMultipleFieldsContainer(inputId, {
            labelDisplayName: options.label,
            role: 'container',
            hintText: "",
            isOpen: true
        });

        // Select the controller sub-container within the field container using the unique ID.
        const controller = fieldContainer.querySelector(`#${id}-container`);

        /**
         * Create a string input field for the "Repository" property.
         * - Defaults to an empty string if not provided in initialValue.
         * - Represents the data container (DataTable, DataView, List, etc.).
         */
        CustomFields.newStringField(
            {
                container: controller,
                initialValue: options.initialValue?.repository || '',
                isBase64Enabled: false,
                isReadonly: false,
                label: 'Repository',
                title: 'Specifies the data container (e.g., DataTable, DataView, or List) used as the data source.'
            },
            (value) => {
                // Build an object containing the updated repository value
                const dataSource = {
                    repository: value
                };

                // Invoke the main callback function with the updated data source
                setCallback(dataSource);
            }
        );

        /**
         * Create a string input field for the "source" property.
         * - Defaults to an empty string if not provided in initialValue.
         * - May represent a connection string, file path, or URL to locate the repository.
         */
        CustomFields.newStringField(
            {
                container: controller,
                initialValue: options.initialValue?.source || '',
                isBase64Enabled: false,
                isReadonly: false,
                label: 'Source',
                title: 'Specifies the connection string, file path, or URL needed to locate the repository.'
            },
            (value) => {
                // Build an object containing the updated source value
                const dataSource = {
                    source: value
                };

                // Invoke the main callback function with the updated data source
                setCallback(dataSource);
            }
        );

        /**
         * Create a data list field for selecting the "Type" of data source.
         * - Defaults to an empty string if not provided in initialValue.
         * - itemSource array is provided with an example for JSON.
         */
        CustomFields.newDataListField(
            {
                container: controller,
                initialValue: options.initialValue?.type || '',
                itemSource: options.itemSource || [],
                label: 'Type',
                title: 'Specifies the format or type of the data source (e.g., CSV, XML, JSON, SQLite, etc.).'
            },
            (value) => {
                // Build an object containing the updated data source type
                const dataSource = {
                    type: value
                };

                // Invoke the main callback function with the updated data source
                setCallback(dataSource);
            }
        );

        /**
         * Adds a toggle switch labeled “For Entity” to the UI, allowing users to choose
         * whether extraction results should be written after each individual entity is
         * processed or only once after all entities have been extracted.
         */
        CustomFields.newSwitchField(
            {
                container: controller,
                initialValue: options.initialValue?.forEntity || false,
                label: 'For Entity',
                title: 'When enabled, results are written immediately after each entity is extracted; when disabled, ' +
                    'results will be written only once after all entities have been processed.',
            },
            (value) => {
                // Convert the incoming string ('true' or 'false') into a proper boolean
                const dataSource = {
                    forEntity: Utilities.convertStringToBool(value)
                };
                // Notify the rest of the system of the updated writing mode
                setCallback(dataSource);
            }
        );

        /**
         * Create a key-value field for "Capabilities".
         * - Defaults to an empty object if not provided in initialValue.
         * - Allows specifying additional capabilities or properties for the data source.
         */
        CustomFields.newKeyValueField(
            {
                container: controller,
                initialValue: options.initialValue?.capabilities || {},
                label: 'Capabilities',
                title: 'Specifies additional capabilities or properties for the data source in a key-value format (e.g., enabling caching, custom parameters, etc.).'
            },
            (value) => {
                // Build an object containing the updated capabilities
                const dataSource = {
                    capabilities: value
                };

                // Invoke the main callback function with the updated data source
                setCallback(dataSource);
            }
        );

        // If an external container is provided, append the field container to it
        if (options.container) {
            options.container.appendChild(fieldContainer);
        }

        // Return the parent container holding the Data Source field
        return options.container ? options.container : fieldContainer;
    }

    /**
     * Creates and configures a new Driver Parameters field with various capability groups.
     *
     * This static method generates a comprehensive UI component for managing driver parameters,
     * including "Always Match", "First Match", and "Vendor Capabilities" groups. It leverages
     * helper functions to create and append fields, handling user interactions and updating
     * the driver parameters accordingly.
     *
     * @param {Object}   options     - Configuration options for the Driver Parameters field.
     * @param {Function} setCallback - A callback function to handle updates to the driver parameters.
     * @returns {HTMLElement} The container element holding the Driver Parameters field.
     */
    static newDriverParametersField(options, setCallback) {
        /**
         * Adds a "First Match" capabilities group to the specified container.
         *
         * This function creates and appends a UI component for managing "First Match" capabilities
         * within the provided container. It constructs data objects based on existing `firstMatch`
         * configurations and initializes an object array fields container to allow users to add,
         * remove, and modify capability groups.
         */
        const newFirstMatchCapabilities = (id, firstMatch) => {
            /**
             * Generates a data object for a "Capabilities" group.
             */
            const newDataObject = (firstMatchCapabilities) => {
                // Create a new data object with the "Capabilities" group properties.
                const dataObject = {};
                const value = firstMatchCapabilities === undefined || firstMatchCapabilities === null
                    ? "{}"
                    : Utilities.convertToJson(firstMatchCapabilities);

                // Define the "capabilities" field with its properties.
                dataObject['capabilities'] = {
                    label: 'Capabilities',
                    title: 'A collection of capabilities with additional custom information for the invocation.',
                    type: 'STRING',
                    value: value
                };

                // Return the fully constructed data object for the "Capabilities" group.
                return dataObject;
            };

            // Initialize an array to hold all data objects for existing "First Match" groups.
            const dataObjects = [];

            // Iterate over each group key to create corresponding data objects.
            for (const item of Object.values(firstMatch)) {
                const schema = newDataObject(item);
                dataObjects.push(schema);
            }

            // If there are no existing groups, initialize with a default empty "Capabilities" group.
            if (dataObjects.length === 0) {
                dataObjects.push(newDataObject(undefined));
            }

            // Configuration options for the object array fields container.
            const arrayFieldOptions = {
                addButtonLabel: 'Add Capabilities Group',
                dataObjects: dataObjects,
                groupName: 'FirstMatch',
                itemLabel: 'Group',
                labelDisplayName: "First Match Capabilities",
                removeButtonLabel: 'Remove',
                role: 'container',
                title: "First Match"
            };

            /* Callback function to handle updates to the "First Match" capabilities.
             * This function processes the updated values from the UI, restructures them into the
             * appropriate format, and invokes the provided `setCallback` to apply the changes.*/
            const objectArrayCallback = (value) => {
                // Initialize an object to hold the updated "First Match" capabilities.
                const firstMatchCapabilities = {};

                // Retrieve all keys from the updated value object.
                const keys = Object.keys(value);

                // Iterate over each key to extract and structure the capabilities data.
                for (const key of keys) {
                    const capabilities = value[key]?.firstMatch?.capabilities;

                    // Skip any entries without capabilities data.
                    if (!capabilities) {
                        continue;
                    }

                    firstMatchCapabilities[key] = Utilities.convertFromJson(capabilities);
                }

                // Construct the driver parameters object with the updated "First Match" capabilities.
                const driverParameters = {
                    firstMatch: firstMatchCapabilities
                };

                // Invoke the callback to apply the updated driver parameters.
                setCallback(driverParameters);
            };

            // Create an object array fields container for managing "First Match" capabilities.
            const firstMatchContainer = newObjectArrayFieldsContainer(`${id}-first-match`, arrayFieldOptions, objectArrayCallback);

            // Return the fully constructed "First Match" capabilities container.
            return firstMatchContainer;
        }

        // Generate a unique identifier for the plugins settings fields.
        const inputId = Utilities.newUid();

        // Escape the unique identifier to ensure it's safe for use in CSS selectors.
        const id = CSS.escape(inputId);

        // Create a main container for the Data Source field using a helper function.
        const fieldContainer = newMultipleFieldsContainer(inputId, {
            labelDisplayName: options.label,
            role: 'container',
            hintText: "Configure driver parameters to optimize automation performance by selecting a web driver, specifying driver binaries, and defining advanced capability groups for precise driver behavior.",
            isOpen: options.isOpen
        });

        // Select the controller sub-container within the field container using the unique ID.
        const controller = fieldContainer.querySelector(`#${id}-container`);

        // Create a new Data List Field for selecting the Web Driver.
        CustomFields.newDataListField(
            {
                allowFreeText: true,
                container: controller,
                initialValue: options.initialValue?.driver || '',
                itemSource: 'Driver',
                label: 'Web Driver',
                title: 'Select the web driver to use.'
            },
            (value) => {
                const driverParameters = {
                    driver: value
                };
                setCallback(driverParameters);
            }
        );

        // Create a new String Field for specifying the Driver Binaries location.
        CustomFields.newStringField(
            {
                container: controller,
                initialValue: options.initialValue?.driverBinaries || '',
                isBase64Enabled: false,
                isReadonly: false,
                label: 'Driver Binaries',
                title: 'The driver binaries location on local machine or grid endpoint.'
            },
            (value) => {
                const driverParameters = {
                    driverBinaries: value
                };
                setCallback(driverParameters);
            }
        );

        // Create a container for the "Always Match" capabilities group.
        const alwaysMatchField = newMultipleFieldsContainer(`${inputId}-always-match`, {
            labelDisplayName: 'Always Match Capabilities',
            role: 'always-match-capabilities'
        });

        // Create a new Key-Value Field for "Always Match" capabilities.
        const alwaysMatch = Utilities.convertToJson(options.initialValue?.capabilities?.alwaysMatch);
        CustomFields.newStringField(
            {
                container: alwaysMatchField.querySelector('[data-g4-role="always-match-capabilities"]'),
                label: 'Capabilities',
                title: 'A collection of capabilities with additional custom information for the invocation.',
                editorType: 'json',
                initialValue: alwaysMatch,
                isBase64Enabled: false
            },
            (value) => {
                const alwaysMatch = Utilities.convertFromJson(value);
                const driverParameters = {
                    capabilities: {
                        alwaysMatch: alwaysMatch
                    }
                };
                setCallback(driverParameters);
            }
        );

        // Append the "Always Match" capabilities container to the main controller.
        controller.appendChild(alwaysMatchField);

        // Create and append the "First Match" capabilities group to the controller.
        const firstMatchField = newFirstMatchCapabilities(
            inputId,
            options.initialValue?.firstMatch || [{}]
        );
        controller.appendChild(firstMatchField);

        // If an external container is provided, append the field container to it
        if (options.container) {
            options.container.appendChild(fieldContainer);
        }

        // Return the parent container holding the Data Source field
        return options.container ? options.container : fieldContainer;
    }

    /**
     * Creates and configures a new Environments Settings field that allows users to:
     * 1. Specify a default environment for automation requests.
     * 2. Toggle whether the environment should be returned in the response.
     * 3. Define key-value pairs for environment variables.
     *
     * @param {Object}       options               - Configuration options for the Environments Settings field.
     * @param {HTMLElement} [options.container]    - The DOM element to which the Environments Settings field will be appended.
     * @param {string}       options.label         - The label identifier for the Environments Settings field.
     * @param {string}      [options.title]        - The title attribute for the field container, often used for tooltips.
     * @param {Object}      [options.initialValue] - The initial settings values for environment configuration.
     * @param {string}      [options.initialValue.defaultEnvironment='SystemParameters'] - Specifies the default environment.
     * @param {boolean}     [options.initialValue.returnEnvironment=false]               - Indicates whether the environment should be returned in the response.
     * @param {Object}      [options.initialValue.environmentVariables={}]               - A collection of static environment variables.
     * @param {Function}     setCallback - A callback function invoked whenever the Environments Settings field data changes.
     *
     * @returns {HTMLElement} The container element that includes the newly created Environments Settings field.
     */
    static newEnvironmentsSettingsField(options, setCallback) {
        // Generate a unique identifier for the environment settings fields.
        const inputId = Utilities.newUid();

        // Escape the unique identifier to ensure it's safe for use in CSS selectors.
        const escapedId = CSS.escape(inputId);

        // Create a container with multiple environment settings fields using the provided ID, label, and title.
        const fieldContainer = newMultipleFieldsContainer(inputId, {
            labelDisplayName: options.label,
            role: 'container',
            hintText: "Configure environment settings to specify the default environment for automation, control whether the environment is returned in responses, and define static environment variables for consistent execution."
        });

        // Select the controller sub-container within the field container using the escaped unique ID.
        const controller = fieldContainer.querySelector(`#${escapedId}-container`);

        // Create a new string field for Default Environment.
        CustomFields.newStringField(
            {
                container: controller,
                initialValue: options.initialValue?.defaultEnvironment || 'SystemParameters',
                isBase64Enabled: false,
                isReadonly: false,
                label: 'Default Environment',
                title: 'The default environment to use for automation requests.'
            },
            (value) => {
                // Build an object containing the updated default environment value
                const environmentsSettings = {
                    defaultEnvironment: value
                };
                // Invoke the main callback function with updated settings
                setCallback(environmentsSettings);
            }
        );

        // Create a new switch field for Return Environment.
        CustomFields.newSwitchField(
            {
                container: controller,
                initialValue: options.initialValue?.returnEnvironment || false,
                label: 'Return Environment',
                title: 'Indicates whether the environment should be returned in the response.'
            },
            (value) => {
                // Convert the string value ('true'/'false') to a boolean
                const environmentsSettings = {
                    returnEnvironment: Utilities.convertStringToBool(value)
                };
                // Invoke the main callback function with updated settings
                setCallback(environmentsSettings);
            }
        );

        // Create a new key-value field for Environment Variables.
        CustomFields.newKeyValueField(
            {
                container: controller,
                initialValue: options.initialValue?.environmentVariables || {},
                label: 'Environment Variables',
                title: 'A list of static environment variables to use for automation requests.'
            },
            (value) => {
                // Build an object containing the updated environment variables
                const environmentsSettings = {
                    environmentVariables: value
                };
                // Invoke the main callback function with updated settings
                setCallback(environmentsSettings);
            }
        );

        // Append the fully constructed environment settings field container to the provided parent container in the DOM.
        if (options.container) {
            options.container.appendChild(fieldContainer);
        }

        // Return the parent container with the appended environment settings field for further manipulation if needed.
        return options.container ? options.container : fieldContainer;
    }

    /**
     * Creates and configures a new Exceptions Settings field, allowing users to toggle
     * whether exceptions should be returned in the response.
     *
     * @param {Object}       options               - Configuration options for the Exceptions Settings field.
     * @param {HTMLElement} [options.container]    - The DOM element to which the Exceptions Settings field will be appended.
     * @param {string}       options.label         - The label identifier for the Exceptions Settings field.
     * @param {string}      [options.title]        - The title attribute for the field container, often used for tooltips.
     * @param {Object}      [options.initialValue] - The initial settings values for exceptions.
     * @param {boolean}     [options.initialValue.returnExceptions=false] - Indicates whether exceptions should be returned in the response.
     * @param {Function}     setCallback - A callback function invoked whenever the Exceptions Settings field data changes.
     *
     * @returns {HTMLElement} The container element that includes the newly created Exceptions Settings field.
     */
    static newExceptionsSettingsField(options, setCallback) {
        // Generate a unique identifier for the exceptions settings fields
        const inputId = Utilities.newUid();

        // Escape the unique identifier to ensure it's safe for use in CSS selectors
        const escapedId = CSS.escape(inputId);

        /**
         * Create a container for the Exceptions Settings field using a helper function.
         * - Accepts the generated ID, label, title, and a role of 'container' for proper structure.
         */
        const fieldContainer = newMultipleFieldsContainer(inputId, {
            labelDisplayName: options.label,
            role: 'container',
            hintText: "Toggle whether detailed exception information should be included in responses to assist with debugging and error analysis."
        });

        /**
         * Select the controller sub-container within the field container using the escaped unique ID.
         * Additional input fields or switches will be placed here.
         */
        const controller = fieldContainer.querySelector(`#${escapedId}-container`);

        /**
         * Create a new switch field for 'ReturnExceptions'.
         * - `initialValue` defaults to false if not specified in `options.initialValue`.
         * - The callback updates the `exceptionsSettings` object with the boolean value of `returnExceptions`.
         */
        CustomFields.newSwitchField(
            {
                container: controller,
                initialValue: options.initialValue?.returnExceptions || false,
                label: 'Return Exceptions',
                title: 'Indicates whether the exceptions should be returned in the response.'
            },
            (value) => {
                // Convert the string value ('true'/'false') to a boolean and update exceptionsSettings
                const exceptionsSettings = {
                    returnExceptions: Utilities.convertStringToBool(value)
                };
                // Invoke the main callback with the updated settings
                setCallback(exceptionsSettings);
            }
        );

        // If a container element is provided, append the field container to it
        if (options.container) {
            options.container.appendChild(fieldContainer);
        }

        // Return the container holding the new Exceptions Settings field
        return options.container ? options.container : fieldContainer;
    }

    /**
     * Creates and configures a new Queue Manager Settings field, allowing users to specify
     * a queue manager type and additional properties through dynamic input fields.
     *
     * @param {Object}       options                             - Configuration options for the Queue Manager Settings field.
     * @param {HTMLElement} [options.container]                  - The DOM element to which the Queue Manager Settings field will be appended.
     * @param {string}       options.label                       - The label identifier for the Queue Manager Settings field.
     * @param {string}      [options.title]                      - The title attribute for the field container, often used for tooltips.
     * @param {Object}      [options.initialValue]               - The initial settings values for the queue manager.
     * @param {string}      [options.initialValue.type='']       - Specifies the type of the queue manager.
     * @param {Object}      [options.initialValue.properties={}] - A key-value map of additional properties.
     * @param {Function}     setCallback                         - A callback function invoked whenever the Queue Manager Settings field data changes.
     *
     * @returns {HTMLElement} The container element that includes the newly created Queue Manager Settings field.
     */
    static newQueueManagerSettingsField(options, setCallback) {
        // Generate a unique identifier for the queue manager settings fields.
        const inputId = Utilities.newUid();

        // Escape the unique identifier to ensure it's safe for use in CSS selectors.
        const escapedId = CSS.escape(inputId);

        /**
         * Create a container with multiple queue manager settings fields, using:
         * - A helper function `newMultipleFieldsContainer` to build the main container.
         * - The generated `inputId`, label, title, and role 'container'.
         */
        const fieldContainer = newMultipleFieldsContainer(inputId, {
            labelDisplayName: options.label,
            role: 'container',
            hintText: "Define the queue manager type and configure its additional properties to control queue management behavior in automation tasks."
        });

        /**
         * Select the controller sub-container within the field container using
         * the escaped unique ID. This is where the input fields will be placed.
         */
        const controller = fieldContainer.querySelector(`#${escapedId}-container`);

        /**
         * Create a new string input field for the 'Type' property of the queue manager.
         * - Uses `newStringField` to render a text input.
         * - The initial value defaults to an empty string if not provided.
         * - The callback function captures changes to the 'Type' and invokes `setCallback`.
         */
        CustomFields.newStringField(
            {
                container: controller,
                initialValue: options.initialValue?.type || '',
                isBase64Enabled: false,
                isReadonly: false,
                label: 'Type',
                title: 'Specifies the type of the queue manager.'
            },
            (value) => {
                const queueManagerSettings = {
                    type: value
                };
                setCallback(queueManagerSettings);
            }
        );

        /**
         * Create a new key-value field for 'Properties'.
         * - Uses `newKeyValueField` to render a section where multiple key-value pairs can be defined.
         * - The initial values default to an empty object if not provided.
         * - The callback function captures changes to 'Properties' and invokes `setCallback`.
         */
        CustomFields.newKeyValueField(
            {
                container: controller,
                label: 'Properties',
                title: 'Additional properties for the queue manager.',
                initialValue: options.initialValue?.properties || {}
            },
            options.initialValue?.properties || {},
            (value) => {
                const queueManagerSettings = {
                    properties: value
                };
                setCallback(queueManagerSettings);
            }
        );

        // If a container element is provided, append the fully constructed field container to it.
        if (options.container) {
            options.container.appendChild(fieldContainer);
        }

        // Return the container that now includes the new Queue Manager Settings field.
        return options.container ? options.container : fieldContainer;
    }

    /**
     * Creates and configures a new Performance Points Settings field that allows users
     * to toggle whether performance points should be returned in the response.
     *
     * @param {Object}       options               - Configuration options for the Performance Points Settings field.
     * @param {HTMLElement} [options.container]    - The DOM element to which the Performance Points Settings field will be appended.
     * @param {string}       options.label         - The label identifier for the Performance Points Settings field.
     * @param {string}      [options.title]        - The title attribute for the field container, often used for tooltips.
     * @param {Object}      [options.initialValue] - The initial settings values.
     * @param {boolean}     [options.initialValue.returnPerformancePoints=false] - Indicates whether performance points should be returned in the response.
     * @param {Function}    setCallback - A callback function invoked whenever the Performance Points Settings field data changes.
     *
     * @returns {HTMLElement} The container element that includes the newly created Performance Points Settings field.
     */
    static newPerformancePointsSettingsField(options, setCallback) {
        // Generate a unique identifier for the performance points settings fields.
        const inputId = Utilities.newUid();

        // Escape the unique identifier to ensure it's safe for use in CSS selectors.
        const escapedId = CSS.escape(inputId);

        /**
         * Create a container with multiple performance points settings fields.
         * - Uses a helper function `newMultipleFieldsContainer` to build the main container.
         * - Passes the ID, label, title, and 'container' role for proper structure and identification.
         */
        const fieldContainer = newMultipleFieldsContainer(inputId, {
            labelDisplayName: options.label,
            role: 'container',
            hintText: "Toggle inclusion of performance points in responses to enable performance diagnostics and analysis."
        });

        /**
         * Select the controller sub-container within the field container using the escaped unique ID.
         * This is where additional input fields or switches will be placed.
         */
        const controller = fieldContainer.querySelector(`#${escapedId}-container`);

        /**
         * Create a new switch field for ReturnPerformancePoints.
         * - `initialValue` is derived from options.initialValue, defaulting to false if not specified.
         * - `label` and `title` describe the field purpose.
         * - The callback converts the string value ('true'/'false') to a boolean and invokes `setCallback`.
         */
        CustomFields.newSwitchField(
            {
                container: controller,
                initialValue: options.initialValue?.returnPerformancePoints || false,
                label: 'Return Performance Points',
                title: 'Indicates whether the performance points should be returned in the response.'
            },
            (value) => {
                const performancePointsSettings = {
                    returnPerformancePoints: Utilities.convertStringToBool(value)
                };
                setCallback(performancePointsSettings);
            }
        );

        // If the user has provided a container in options, append the fully constructed field container to it.
        if (options.container) {
            options.container.appendChild(fieldContainer);
        }

        /**
         * Return the parent container with the appended Performance Points Settings field,
         * allowing further manipulation or inspection outside this function if needed.
         */
        return options.container ? options.container : fieldContainer;
    }

    /**
     * Creates and configures a new Plugins Settings field consisting of:
     * 1. An array of external repository definitions, each represented as a data object schema.
     * 2. A switch field to toggle the 'forceRuleReference' property.
     * 
     * This field is built by transforming existing external repository data into
     * standardized schemas, then rendering them in an object array container, followed
     * by a switch toggle for the 'forceRuleReference' setting.
     *
     * @param {Object}       options            - Configuration options for the Plugins Settings field.
     * @param {HTMLElement} [options.container] - The DOM element to which the Plugins Settings field will be appended.
     * @param {string}       options.label      - Identifier for the Plugins Settings field, used for display formatting.
     * @param {string}      [options.title]     - The title attribute for the field container, often used for tooltips.
     * @param {Object}      [options.initialValue={ externalRepositories: [{}] }] - Initial plugin settings data.
     *   - `externalRepositories`: An array of objects representing external repositories, each of which is transformed into a data object schema.
     *   - `forceRuleReference`: A boolean indicating whether rule references should be forced (defaults to `true` if not provided).
     * @param {Function} setCallback            - A callback function invoked whenever the Plugins Settings field data changes.
     *
     * @returns {HTMLElement} The container element that includes the newly created Plugins Settings field.
     */
    static newPluginsSettingsField(options, setCallback) {

        // Initialize MCP server data objects based on provided options and a callback for handling changes.
        const initializeServers = (options, setCallback) => {
            // Generates a data object schema for an external repository.
            const newDataObject = (server) => {
                // Initialize an empty object to hold the data object schema.
                const dataObject = {};

                dataObject['name'] = {
                    label: 'Name',
                    title: 'The name of the external repository.',
                    type: 'STRING',
                    value: server?.name
                };

                dataObject['type'] = {
                    label: 'Type',
                    title: 'The type of the external repository.',
                    type: 'STRING',
                    value: server?.type
                };

                dataObject['url'] = {
                    label: 'Url',
                    title: 'The URL of the external repository.',
                    type: 'STRING',
                    value: server?.url
                };

                dataObject['command'] = {
                    label: 'Command',
                    title: 'The command to execute for the external repository.',
                    type: 'STRING',
                    value: server?.command
                };

                dataObject['arguments'] = {
                    label: 'Arguments',
                    title: 'The command-line arguments passed to the external repository command.',
                    type: 'ARRAY',
                    value: server?.arguments || []
                };

                dataObject['headers'] = {
                    label: 'Headers',
                    title: 'The HTTP headers sent when connecting to the external repository.',
                    type: 'KEYVALUE',
                    value: server?.headers || {}
                };

                dataObject['environment'] = {
                    label: 'Environment',
                    title: 'The environment variables used when starting the external repository command.',
                    type: 'KEYVALUE',
                    value: server?.environment || {}
                };

                // Return the constructed data object schema for the external repository.
                return dataObject;
            };

            // Generate a unique identifier for the plugins settings fields.
            const inputId = Utilities.newUid();

            // Initialize external repositories with existing data or a default empty object.
            const servers = options.initialValue?.servers || {};

            // Prepare an array to hold data object schemas for each external repository.
            const dataObjects = [];

            // Retrieve all keys (indices) from the servers object.
            const keys = Object.keys(servers);

            // Build a data object schema for each configured MCP server entry.
            for (const key of keys) {
                // Read the current server configuration from the servers dictionary.
                const server = servers[key];

                // Copy the dictionary key into the server object so the generated schema
                // also includes the server name as a field.
                server.name = server?.name || key;

                // Create the data object schema for the current server.
                const schema = newDataObject(server);

                // Add the generated schema to the result collection.
                dataObjects.push(schema);
            }

            // Add a new data object schema if no external repositories are provided.
            if (dataObjects.length === 0) {
                dataObjects.push(newDataObject(undefined));
            }

            // Configuration options for the object array fields container.
            const arrayFieldOptions = {
                addButtonLabel: 'Add MCP Server',
                dataObjects: dataObjects,
                groupName: 'Servers',
                hintText: 'Configure MCP server settings—including authentication, headers, and capabilities—and toggle rule reference enforcement for consistent plugin behavior.',
                itemLabel: 'MCP Server',
                labelDisplayName: 'MCP Servers',
                removeButtonLabel: 'Remove',
                role: 'container',
                title: options.title
            };

            // Create the object array fields container with the provided options and callback.
            return newObjectArrayFieldsContainer(inputId, arrayFieldOptions, setCallback);
        }

        // Initialize external repository data objects based on provided options and a callback for handling changes.
        const initializeExternals = (options, setCallback) => {
            // Generates a data object schema for an external repository.
            const newDataObject = (externalRepository) => {
                // Initialize an empty object to hold the data object schema.
                const dataObject = {};

                // Define the 'url' field for the external repository.
                dataObject['url'] = {
                    label: 'Url',
                    title: 'The URL of the external repository.',
                    type: 'STRING',
                    value: externalRepository?.url || ''
                };

                // Define the 'version' field for the external repository.
                dataObject['version'] = {
                    label: 'Version',
                    title: 'The API version of the external repository.',
                    type: 'NUMBER',
                    value: externalRepository?.version || ''
                };

                // Define the 'name' field for the external repository.
                dataObject['name'] = {
                    label: 'Name',
                    title: 'The name of the external repository.',
                    type: 'STRING',
                    value: externalRepository?.name || ''
                };

                // Define the 'username' field for authenticating with the external repository.
                dataObject['username'] = {
                    label: 'Username',
                    title: 'The username to authenticate with the external repository.',
                    type: 'STRING',
                    value: externalRepository?.username || ''
                };

                // Define the 'password' field for authenticating with the external repository.
                dataObject['password'] = {
                    label: 'Password',
                    title: 'The password to authenticate with the external repository.',
                    type: 'STRING',
                    value: externalRepository?.password || ''
                };

                // Define the 'timeout' field for request timeout settings.
                dataObject['timeout'] = {
                    label: 'Timeout',
                    title: 'The time in seconds to wait before the request times out (default 300 seconds).',
                    type: 'NUMBER',
                    value: externalRepository?.timeout || '300'
                };

                // Define the 'headers' field for request headers.
                dataObject['headers'] = {
                    label: 'Headers',
                    title: 'A collection of headers to be included in the request.',
                    type: 'KEYVALUE',
                    value: externalRepository?.headers || {}
                };

                // Define the 'capabilities' field for additional custom information.
                dataObject['capabilities'] = {
                    label: 'Capabilities',
                    title: 'A collection of capabilities with additional custom information for the invocation.',
                    type: 'KEYVALUE',
                    value: externalRepository?.capabilities || {}
                };

                // Return the fully constructed data object schema for the external repository.
                return dataObject;
            };

            // Generate a unique identifier for the plugins settings fields.
            const inputId = Utilities.newUid();

            // Initialize external repositories with existing data or a default empty object.
            const externalRepositories = options.initialValue?.externalRepositories || [{}];

            // Prepare an array to hold data object schemas for each external repository.
            const dataObjects = [];

            // Retrieve all keys (indices) from the externalRepositories object.
            const indexes = Object.keys(externalRepositories);

            // Iterate over each external repository to create its data object schema.
            for (const index of indexes) {
                const schema = newDataObject(externalRepositories[index]);
                dataObjects.push(schema);
            }

            // Add a new data object schema if no external repositories are provided.
            if (dataObjects.length === 0) {
                dataObjects.push(newDataObject(undefined));
            }

            // Configuration options for the object array fields container.
            const arrayFieldOptions = {
                addButtonLabel: 'Add External Repository',
                dataObjects: dataObjects,
                groupName: 'ExternalRepositories',
                hintText: 'Configure external repository definitions—including authentication, headers, and capabilities—and toggle rule reference enforcement for consistent plugin behavior.',
                itemLabel: 'External Repositories',
                labelDisplayName: 'External Repositories',
                removeButtonLabel: 'Remove',
                role: 'container',
                title: options.title
            };

            // Create the object array fields container with the provided options and callback.
            return newObjectArrayFieldsContainer(inputId, arrayFieldOptions, setCallback);
        }

        // Generate a unique identifier for the plugins settings fields.
        const inputId = Utilities.newUid();

        // Create a container with multiple plugin settings fields
        // and passing the generated ID, label, title, and role 'container'.
        const fieldContainer = newMultipleFieldsContainer(inputId, {
            labelDisplayName: options.label,
            role: 'container',
            hintText: 'Configure external plugin sources and rule initialization behavior.',
            isOpen: options.isOpen
        });

        // Initialize the servers and external repositories containers using the respective functions defined above.
        const serversContainer = initializeServers(options, setCallback);
        const repositoriesContainer = initializeExternals(options, setCallback);

        // Append the servers and external repositories containers to the main field container.
        fieldContainer.appendChild(serversContainer);
        fieldContainer.appendChild(repositoriesContainer);

        // Set the initial forceRuleReference value to true if not provided.
        const initialValue = options.initialValue;
        const isNull = initialValue?.forceRuleReference === null;
        const isUndefined = initialValue?.forceRuleReference === undefined;
        const forceRuleReference = isNull || isUndefined ? true : initialValue?.forceRuleReference;

        // Append new switch field for ForceRuleReference.
        CustomFields.newSwitchField(
            {
                container: fieldContainer,
                initialValue: forceRuleReference,
                label: 'Force Rule Reference',
                title: 'Indicates whether rule references should be forced when reused across different jobs. When set to `true` (the default), a new copy of the rule with a new reference will be created.'
            },
            (value) => {
                const pluginsSettings = {
                    forceRuleReference: Utilities.convertStringToBool(value)
                };
                setCallback(pluginsSettings);
            }
        );

        // Append the fully constructed plugins settings field container to the provided parent container in the DOM.
        if (options.container) {
            options.container.appendChild(fieldContainer);
        }

        // Return the parent container with the appended plugins settings field for further manipulation if needed.
        return options.container ? options.container : fieldContainer;
    }

    /**
     * Creates and configures a new Screenshots Settings field that allows users to:
     * 1. Specify an output folder for saving screenshots.
     * 2. Toggle whether screenshots should be converted to Base64.
     * 3. Toggle whether screenshots should be captured only on exceptions.
     * 4. Toggle whether screenshots should be included in the response.
     *
     * @param {Object}       options               - Configuration options for the Screenshots Settings field.
     * @param {HTMLElement} [options.container]    - The DOM element to which the Screenshots Settings field will be appended.
     * @param {string}       options.label         - The label identifier for this field container.
     * @param {string}      [options.title]        - An optional title (tooltip) for the field container.
     * @param {Object}      [options.initialValue] - An object containing initial settings values.
     * @param {string}      [options.initialValue.outputFolder='.']        - The default folder path for saving screenshots.
     * @param {boolean}     [options.initialValue.convertToBase64=false]   - Indicates whether screenshots should be converted to Base64 strings.
     * @param {boolean}     [options.initialValue.onExceptionOnly=false]   - Indicates whether screenshots should be captured only for exceptions.
     * @param {boolean}     [options.initialValue.returnScreenshots=false] - Indicates whether screenshots should be returned in the response.
     * @param {Function}     setCallback - A callback function invoked whenever a setting in the Screenshots field changes.
     *
     * @returns {HTMLElement} The container element that includes the newly created Screenshots Settings field.
     */
    static newScreenshotsSettingsField(options, setCallback) {
        // Generate a unique identifier for the screenshots settings fields
        const inputId = Utilities.newUid();

        // Escape the unique identifier to ensure it's safe for use in CSS selectors
        const escapedId = CSS.escape(inputId);

        /**
         * Create a container for the Screenshots Settings field using a helper function.
         * - Accepts the generated ID, label, title, and a role of 'container' for proper structure.
         */
        const fieldContainer = newMultipleFieldsContainer(inputId, {
            labelDisplayName: options.label,
            role: 'container',
            hintText: "Configure screenshot output settings, including the save folder, Base64 conversion, exception-only capture, and inclusion in automation responses."
        });

        /**
         * Select the controller sub-container within the field container using the escaped unique ID.
         * Additional input fields or switches will be placed here.
         */
        const controller = fieldContainer.querySelector(`#${escapedId}-container`);

        /**
         * Create a new string field for the "OutputFolder".
         * - Defaults to '.' if not provided in initialValue.
         * - Used to specify the folder path for saving screenshots.
         */
        CustomFields.newStringField(
            {
                container: controller,
                initialValue: options.initialValue?.outputFolder || '.',
                isBase64Enabled: false,
                isReadonly: false,
                label: 'Output Folder',
                title: 'Specifies the default folder path for saving screenshots.'
            },
            (value) => {
                // Build an object containing the updated output folder value
                const environmentsSettings = {
                    outputFolder: value
                };
                // Invoke the main callback function with updated settings
                setCallback(environmentsSettings);
            }
        );

        /**
         * Create a new switch field for "AutoScreenshots".
         * - Indicates whether screenshots should be automatically captured during the automation process.
         */
        CustomFields.newSwitchField(
            {
                container: controller,
                initialValue: options.initialValue?.autoScreenshots || false,
                label: 'Auto Screenshots',
                title: 'Indicates whether screenshots should be automatically captured during the automation process.'
            },
            (value) => {
                const screenshotsSettings = {
                    autoScreenshots: Utilities.convertStringToBool(value)
                };
                setCallback(screenshotsSettings);
            }
        );

        /**
         * Create a new switch field for "ConvertToBase64".
         * - Indicates whether screenshots should be converted to Base64 strings.
         * - If true, base64 data is included in the response.
         */
        CustomFields.newSwitchField(
            {
                container: controller,
                initialValue: options.initialValue?.convertToBase64 || false,
                label: 'Convert To Base64',
                title: 'Indicates whether screenshots should be converted to Base64 strings. The Base64 data will be included in the response.'
            },
            (value) => {
                const screenshotsSettings = {
                    convertToBase64: Utilities.convertStringToBool(value)
                };
                setCallback(screenshotsSettings);
            }
        );

        /**
         * Create a new switch field for "ExceptionsOnly".
         * - Indicates whether screenshots should be captured only on exceptions.
         */
        CustomFields.newSwitchField(
            {
                container: controller,
                initialValue: options.initialValue?.onExceptionOnly || false,
                label: 'Exceptions Only',
                title: 'Indicates whether screenshots should be captured only on exceptions.'
            },
            (value) => {
                const screenshotsSettings = {
                    onExceptionOnly: Utilities.convertStringToBool(value)
                };
                setCallback(screenshotsSettings);
            }
        );

        /**
         * Create a new switch field for "ReturnScreenshots".
         * - Indicates whether screenshots should be included in the response.
         */
        CustomFields.newSwitchField(
            {
                container: controller,
                initialValue: options.initialValue?.returnScreenshots || false,
                label: 'Return Screenshots',
                title: 'Indicates whether screenshots should be returned in the response.'
            },
            (value) => {
                const screenshotsSettings = {
                    returnScreenshots: Utilities.convertStringToBool(value)
                };
                setCallback(screenshotsSettings);
            }
        );

        // If the user has provided a container in options, append the field container to it
        if (options.container) {
            options.container.appendChild(fieldContainer);
        }

        // Return the container holding the new Screenshots Settings field
        return options.container ? options.container : fieldContainer;
    }
}
class CustomFields {
    // TODO: Add support for text fields with data list suggestions.
    /**
     * Creates a new array field that allows users to dynamically add multiple input values.
     * The first input field is initialized with the first value from `options.initialValue` (if any),
     * and subsequent values are added to a separate container below.
     * Whenever the field content changes, a callback is invoked with the updated list of values.
     *
     * @param {Object}         options                  - Configuration options for the array field.
     * @param {HTMLElement}   [options.container]       - The DOM element to which the array field will be appended.
     * @param {string}         options.label            - The label identifier for the array field, converted from PascalCase to a space-separated format for display.
     * @param {string}        [options.title]           - The title attribute for the field container, often used for tooltips.
     * @param {Array<string>} [options.initialValue=[]] - An array of initial values to populate the field. The first value is used in the main input row, and the rest are added to a separate container.
     * @param {Function}       setCallback              - Callback function to handle changes to the array field's values.
     *
     * @returns {HTMLElement} The container element that includes the newly created array field.
     */
    static newArrayField(options, setCallback) {
        /**
         * Creates and appends a new input row within the container that matches the specified ID.
         *
         * This function locates the container element using the provided `id`, and then invokes
         * the `newInput` function to create a new row containing an input field and a remove button.
         * If the container is not found, the function returns without taking any action.
         */
        const newInputCallback = (id, setCallback) => {
            // Select the container element based on the provided ID, targeting
            // the controller and the corresponding input container.
            const container = document.querySelector(`#${id}-controller > #${id}-input-container`);

            // If the container does not exist, return early without creating a new input row.
            if (!container) {
                return;
            }

            // Create and return a new input row within the located container by invoking `newInput`.
            return newInput({ container: container }, setCallback);
        }

        /**
         * Creates a new row containing an input field and a remove button,
         * then appends it to the specified container. The input field allows
         * users to enter a value associated with `data-g4-role="valueitem"`,
         * and the remove button provides the option to remove the row from
         * the container.
         */
        const newInput = (options, setCallback) => {
            // Create a div element to serve as the row container for the input and remove button
            const row = document.createElement('div');
            row.dataset.g4Role = 'input-row';

            // Create the text input field
            const input = document.createElement('input');
            input.type = 'text';
            input.value = options.value || '';
            input.dataset.g4Role = 'valueitem';
            input.setAttribute('title', options.value);

            // Create the remove button
            const removeButton = document.createElement('button');
            removeButton.type = 'button';
            removeButton.textContent = '-';

            // Add a click event listener to the remove button
            removeButton.addEventListener('click', () => {
                // Remove the row from the container
                row.remove();

                // Locate the controller section within the closest field container
                const titleContainer = options.container
                    .closest('[data-g4-role="field"]')
                    .querySelector('[data-g4-role="controller"]');

                // Invoke the callback with the updated container
                callback(titleContainer, setCallback);
            });

            // Append the remove button and the input to the row
            row.appendChild(removeButton);
            row.appendChild(input);

            // Finally, append the row to the specified container
            options.container.appendChild(row);

            // Return the input element in case further actions or manipulations are needed
            return input;
        }

        /**
         * Processes a list of input elements within the specified container
         * and invokes the provided callback function with the extracted values.
         *
         * Steps:
         * 1. Locates all input elements that have the attribute data-g4-role="valueitem".
         * 2. Updates the title attribute of each input to mirror its current value.
         * 3. Collects all non-empty input values into an array.
         * 4. Passes this array to the setCallback function for further handling.
         */
        const callback = (container, setCallback) => {
            // Retrieve all input elements with data-g4-role="valueitem" within the container
            const inputs = container.querySelectorAll('input[data-g4-role="valueitem"]');
            const inputArray = Array.from(inputs);

            // Map over the inputs to update their title attributes and collect their values
            const values = inputArray.map(input => {
                // Update the title attribute to reflect the current value
                input.title = input.value;

                // Return the trimmed value for possible processing
                return input.value;
            }).filter(item => item != null && item.trim() !== ''); // Filter out any null or empty string values

            // Invoke the callback function with the filtered array of values
            setCallback(values);
        }

        // Generate a unique identifier for this array field to maintain distinctness in the DOM
        const inputId = Utilities.newUid();

        // Escape the identifier for safe usage in CSS selectors
        const escapedId = CSS.escape(inputId);

        // Extract the initial values or default to an empty array if not provided
        const values = options.initialValue || [];

        // If there are any initial values, use the first one for the main input; otherwise, use an empty string
        const mainInputValue = values.length > 0 ? values[0] : '';

        // Convert the label from PascalCase to a space-separated format for better readability
        const labelDisplayName = options.label;

        // Create the primary field container using a helper function
        const fieldContainer = newFieldContainer(inputId, labelDisplayName, options.title);

        // Select the sub-container within the field container where elements will be inserted
        const controllerContainer = fieldContainer.querySelector('[data-g4-role="controller"]');

        /**
         * Construct the main HTML structure:
         * - A button to add new input rows.
         * - A text input field initialized with `mainInputValue`.
         * - An empty container (identified by `id="${inputId}-input-container"`) where subsequent inputs will be appended.
         */
        const html = `
        <div data-g4-role="input-row">
            <button type="button">+</button>
            <input type="text" data-g4-role="valueitem" title="${mainInputValue}" value="${mainInputValue}" />
        </div>
        <div id="${inputId}-input-container"></div>`;

        // Insert the constructed HTML block into the controller container
        controllerContainer.insertAdjacentHTML('beforeend', html);

        // Select the "+" button and attach a click event to create new input rows
        const botton = controllerContainer.querySelector('button');
        botton.addEventListener('click', () => newInputCallback(escapedId));

        // Select the container where additional input rows will be placed
        const inputContainer = fieldContainer.querySelector(`#${escapedId}-input-container`);

        // For each remaining value (skipping the first one), create an additional input row in the container
        for (const value of values.slice(1)) {
            newInput({ container: inputContainer, value: value }, setCallback);
        }

        // Whenever an input event occurs within the field container, update the array of values via callback
        fieldContainer.addEventListener('input', () => callback(fieldContainer, setCallback));

        // If an external container is provided, append the entire field container to it
        if (options.container) {
            options.container.appendChild(fieldContainer);
        }

        // Return the container that includes the newly created array field
        return options.container ? options.container : fieldContainer;
    }

    /**
     * Creates a button + input field pair inside a multi-field container.
     * Allows a user to enter a branch value and trigger a callback when the button is clicked.
     *
     * @param   {Object}   options     - Configuration containing button/input settings and an optional container.
     * @param   {Function} setCallback - Callback invoked on button click with the entered value.
     * 
     * @returns {HTMLElement} The rendered field container.
     */
    static newButtonField(options, setCallback) {

        // Generate unique IDs used for DOM element references.
        const id = Utilities.newUid();
        const escapedId = CSS.escape(id);
        const fieldId = `field-${id}`;
        const buttonId = `button-${id}`;
        const inputId = `input-${id}`;

        // Create the surrounding multi-field container for branch definitions.
        const fieldContainer = newMultipleFieldsContainer(`${id}`, {
            labelDisplayName: "Branches",
            role: "branches-container",
            hintText: "Case branches that determine which action path runs at runtime.",
            isOpen: true
        });

        // Container inside fieldContainer where branch items will be inserted.
        const branchesContainer = fieldContainer.querySelector(`#${escapedId}-branches-container`);

        // Create the action button used to trigger the callback with input value.
        const button = document.createElement("button");
        button.setAttribute("type", "button");
        button.setAttribute("id", buttonId);
        button.setAttribute("title", options.button.title || "");
        button.setAttribute("style", "margin-top:0.2em;");
        button.textContent = options.button.label || "Button";

        // When clicked, read the input value and pass it to the provided callback.
        button.addEventListener("click", () => {
            const value = document.getElementById(inputId).value || "";

            setCallback({
                id: inputId,
                branchValue: value
            });
        });

         // Normalize initial value.
         // Accepts empty, missing, or literal "undefined" and converts them to an empty string.
        options.initialValue = (!options.initialValue || options.initialValue === "undefined")
            ? ""
            : options.initialValue;

        // Create the user input element for entering the branch value.
        const inputElement = document.createElement("input");
        inputElement.setAttribute("type", "text");
        inputElement.setAttribute("id", inputId);

        // Metadata used by the editor to map this field to workflow parameters.
        inputElement.dataset.g4Attribute = options.input.label;
        inputElement.setAttribute("spellcheck", "false");
        inputElement.setAttribute("title", options.input.title || "");
        inputElement.value = options.input.initialValue || "";

        // Create a field container wrapper with a title and description.
        const inputContainer = newFieldContainer(
            fieldId,
            options.input.label,
            options.input.title || ""
        );

        // Insert both the text input and the button into the wrapper.
        inputContainer.appendChild(inputElement);
        inputContainer.appendChild(button);

        // Add the wrapper into the branches section of the main container.
        branchesContainer.appendChild(inputContainer);

        // If an external container was supplied, append the constructed field to it.
        if (options.container) {
            options.container.appendChild(fieldContainer);
        }

        // Return whichever container is being used.
        return options.container || fieldContainer;
    }

    /**
     * Creates a new data list field (input with datalist) that allows users to type and select an option from a predefined list.
     * The list of items is derived from the provided `itemSource`, which can be fetched and processed by `getItems`.
     *
     * @param {Object}       options                  - Configuration options for the data list field.
     * @param {HTMLElement} [options.container]       - The DOM element to which the data list field will be appended.
     * @param {string}       options.label            - The label identifier for the data list field (converted to a space-separated string for display).
     * @param {string}      [options.title]           - The title attribute for the field container, often used for tooltips.
     * @param {string}      [options.itemSource]      - The source from which the items are fetched and processed by `getItems`.
     * @param {string}      [options.initialValue=''] - The initial value shown in the data list input. Defaults to an empty string if not provided or `'undefined'`.
     * @param {Function}     setCallback              - A callback function invoked whenever the input value changes.
     *
     * @returns {HTMLElement} The container element that includes the newly created data list field.
     */
    static newDataListField(options, setCallback) {
        /**
         * Retrieves and processes items from a given source, returning a sorted object of items with their manifest details.
         *
         * Depending on the type of `itemSource`, this function performs one of two processes:
         * 1. **String**: Treats `itemSource` as a key for the `_cache` object, then transforms the retrieved items into a standardized format.
         * 2. **Array**: Assumes `itemSource` is an array of objects with `name` and `description` properties, and transforms them accordingly.
         *
         * The items are finally sorted alphabetically by their keys before being returned.
         */
        const getItems = (itemSource) => {
            // Define a cache object to store items retrieved by key.
            let items;

            // Check if itemSource is a string (used as a key to retrieve items from _cache)
            if (typeof itemSource === 'string') {
                // Retrieve the cached items if the key exists; otherwise default to an empty object
                items = (itemSource in _cache) ? _cache[itemSource] : {};

                /**
                 * Transform each plugin, listed once, into a standardized format.
                 * - name   : The bare key, or the qualified Namespace:Key name when namespaces share the key.
                 * - summary: Extracted from item?.manifest?.summary or defaults to ['No summary available'].
                 */
                items = getCacheEntries(items).reduce((itemsByName, { name, model: item }) => {
                    itemsByName[name] = { manifest: { summary: item?.manifest?.summary || ['No summary available'] } };
                    return itemsByName;
                }, {});
            }
            // Check if itemSource is an array
            else if (Array.isArray(itemSource)) {
                /**
                 * Transform the array of items into a standardized format.
                 * - key    : Derived from item.name or defaults to 'No name available'.
                 * - summary: Extracted from item.description (or can be undefined if not present).
                 */
                items = itemSource.reduce((obj, item) => {
                    const key = item.name || 'No name available';
                    obj[key] = { manifest: { summary: item.description } };
                    return obj;
                }, {});
            }
            // Reject unsupported item sources with a TypeError so callers can distinguish contract violations.
            else {
                throw new TypeError('Invalid itemSource type. Must be a string or an array.');
            }

            /**
             * Sort the items object by its keys in alphabetical order.
             * The sorted keys are then used to reconstruct the object in sorted order.
             */
            items = Object.keys(items)
                .sort((i, j) => i.localeCompare(j))
                .reduce((obj, key) => {
                    obj[key] = items[key];
                    return obj;
                }, {});

            // Return the sorted items object
            return items;
        };

        /**
         * Updates external state via a provided setter callback.
         *
         * This helper is intentionally defensive:
         * - It verifies the callback is a function before invoking it
         * - Prevents runtime errors when the setter is optional or not provided
         */
        const updateState = (value, setCallback) => {
            // Guard clause:
            // If no valid setter was provided, do nothing.
            // This avoids `TypeError: setCallback is not a function`
            if (typeof setCallback !== 'function') {
                return;
            }

            // Remember the last published value so a cleared field is committed only once.
            committedValue = value;

            // Forward the value to the provided state setter
            setCallback(value);
        };

        // Generate a unique ID for the datalist input field to ensure uniqueness in the DOM
        const inputId = Utilities.newUid();

        // Escape the unique ID for safe usage in CSS selectors
        const escapedId = CSS.escape(inputId);

        // Convert the label from PascalCase to a space-separated format for display
        const labelDisplayName = options.label;

        // Retrieve and process items from the provided item source
        const items = Object.entries(getItems(options.itemSource)).map(([key, value]) => ({
            value: key,
            manifest: value.manifest
        }));

        // Validate and sanitize the initial value; default to an empty string if invalid or 'undefined'
        options.initialValue = !options.initialValue || options.initialValue === 'undefined'
            ? ''
            : options.initialValue;

        // Track the last value published to the owner, starting from the initial value.
        let committedValue = options.initialValue;

        /**
         * Construct the HTML for the input and its associated datalist:
         * 1. An <input> element with its 'list' attribute referencing the datalist ID.
         * 2. A <datalist> element containing <option> elements for each item.
         *    - The first option is a disabled, selected placeholder prompting user selection.
         *    - Each subsequent option has a value, label, and display text derived from the item data.
         */
        let html = `
        <input
            id="${inputId}-input"
            type="text"
            autocomplete="off"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded="false"
            aria-controls="${inputId}-datalist"
            aria-activedescendant=""
            style="z-index: 10"
            title="${options.initialValue === '' ? 'Please select an option' : options.initialValue}"
        />
        
        <div
            id="${inputId}-datalist"
            class="sqd-listbox"
            role="listbox">
        </div>
        
        <div class="sqd-listbox--tip">
            ↑ ↓ to navigate, Enter to select, Esc to close.
        </div>
        `

        // Create the main field container, specifying the unique ID, display label, and optional title
        const fieldContainer = newFieldContainer(inputId, labelDisplayName, options.title);

        // Select the sub-container within the field container where the input/datalist HTML will be appended
        const controllerContainer = fieldContainer.querySelector('[data-g4-role="controller"]');
        controllerContainer.style = "position: relative; isolation: isolate;";

        // Insert the constructed HTML for the input and datalist into the controller container
        controllerContainer.insertAdjacentHTML('beforeend', html);

        const list = fieldContainer.querySelector(`#${escapedId}-datalist`);

        // Select the newly inserted <input> element for further setup
        const input = controllerContainer.querySelector('input ');

        // Apply the validated initial value to the input
        input.value = options.initialValue;

        // Store the filtered list of items based on user input;
        // initialized as empty until the user interacts with the input
        let filtered = [];

        // Track the index of the currently active option in the listbox for keyboard navigation.
        let activeIndex = -1;

        // True once the user moves through the options with the arrow keys since the last input,
        // so Enter on an empty field selects the option only when the user explicitly navigated to it.
        let isNavigated = false;

        // When true, the field commits the typed value (free text) on Enter and on blur,
        // in addition to committing on option selection. Defaults to false (selection-only).
        const allowFreeText = options.allowFreeText === true;

        /**
         * Closes the listbox and clears its active-option state without committing a value.
         */
        const closeDataList = () => {
            // Reset the visual and accessible list state together so they cannot diverge.
            list.style.display = "none";
            input.setAttribute("aria-expanded", "false");
            input.setAttribute("aria-activedescendant", "");
            activeIndex = -1;
        };

        /**
         * Applies one keyboard-navigation index to the listbox presentation.
         *
         * @param {number} nextActiveIndex - Index selected after applying the navigation boundary.
         */
        const setActiveOption = (nextActiveIndex) => {
            // Publish the new active index before synchronizing the option elements and viewport.
            activeIndex = nextActiveIndex;
            isNavigated = true;
            input.setAttribute("aria-activedescendant", `opt-${activeIndex}`);

            Array
                .from(list.children)
                .forEach((optionElement, optionIndex) =>
                    optionElement.setAttribute("aria-selected", optionIndex === activeIndex)
                );

            document
                .getElementById(`opt-${activeIndex}`)
                ?.scrollIntoView({ block: "nearest" });
        };

        /**
         * Commits literal input when Enter is permitted to represent free text.
         *
         * @param {KeyboardEvent} event - Keyboard event that may request a free-text commit.
         */
        const setFreeTextValue = (event) => {
            const isEnterKey = event.key === "Enter";
            const isFreeTextCommit = isEnterKey && allowFreeText;

            // Ignore every empty-list key path except an explicitly permitted Enter commit.
            if (!isFreeTextCommit) {
                return;
            }

            // Prevent form submission, close the list, and publish the literal typed value.
            event.preventDefault();
            closeDataList();
            input.title = input.value || "Please select an option";
            updateState(input.value, setCallback);
        };

        /**
         * Commits the highlighted option or the permitted literal input value.
         *
         * @param {KeyboardEvent} event - Enter event that requested the current value.
         */
        const setCurrentValue = (event) => {
            // An empty field without explicit navigation clears the value instead of taking the first option.
            const isEmptyInput = input.value.trim() === "";
            if (isEmptyInput && !isNavigated) {
                event.preventDefault();
                closeDataList();
                input.value = "";
                input.title = "Please select an option";
                updateState("", setCallback);
                return;
            }

            const isActiveIndex = activeIndex >= 0;
            const activeOption = isActiveIndex
                ? filtered[activeIndex]
                : undefined;
            const hasActiveOption = isActiveIndex && Boolean(activeOption);
            const isValueAllowed = hasActiveOption || allowFreeText;

            // Leave Enter untouched when neither a highlighted option nor free text can be committed.
            if (!isValueAllowed) {
                return;
            }

            // Prevent form submission and close the list before publishing the resolved value.
            event.preventDefault();
            closeDataList();

            if (hasActiveOption) {
                input.value = activeOption.value;
                input.title = activeOption.manifest.summary || "No summary available";
            } else {
                input.title = input.value || "Please select an option";
            }

            // Notify the field owner only after the input and accessibility state are synchronized.
            updateState(input.value, setCallback);
        };

        /**
         * Routes supported keyboard actions while preserving the listbox's open and filtered state.
         *
         * @param {KeyboardEvent} event - Keyboard event raised by the datalist input.
         */
        const onDataListKeyDown = (event) => {
            const isListEmpty = filtered.length === 0;

            // Give an empty list one free-text commit opportunity, then stop all navigation handling.
            if (isListEmpty) {
                setFreeTextValue(event);
                return;
            }

            const isDownKey = event.key === "ArrowDown";
            const isUpKey = event.key === "ArrowUp";
            const isNavigationKey = isDownKey || isUpKey;
            const isListClosed = list.style.display !== "block";
            const isClosedNonNavigationKey = isListClosed && !isNavigationKey;

            // Ignore non-navigation keys while closed so Enter and Escape retain their prior behavior.
            if (isClosedNonNavigationKey) {
                return;
            }

            // Reuse filtering to populate a closed list before applying its first navigation step.
            if (isListClosed) {
                input.dispatchEvent(new Event("input"));
            }

            // Route one mutually exclusive key action so the handler remains flat and auditable.
            switch (event.key) {
                case "ArrowDown":
                    event.preventDefault();
                    setActiveOption(Math.min(activeIndex + 1, filtered.length - 1));
                    return;
                case "ArrowUp":
                    event.preventDefault();
                    setActiveOption(Math.max(activeIndex - 1, 0));
                    return;
                case "Enter":
                    setCurrentValue(event);
                    return;
                case "Escape":
                    closeDataList();
                    return;
                default:
                    return;
            }
        };

        /**
         * Handles live filtering of listbox options based on user input.
         *
         * Behavior:
         * - Filters `items` by matching `item.value` against the input text
         * - Limits results (20 when searching, 8 when empty)
         * - Resets and manages active option index
         * - Rebuilds the listbox DOM on each input event
         * - Maintains proper ARIA state for accessibility
         */
        input.addEventListener("input", () => {
            // Normalize user input for case-insensitive matching
            const query = (input.value || "").toLowerCase().trim();

            // Filter items based on query:
            // - If query exists → match value and cap at 20 results
            // - If empty → show first 8 items only
            filtered = query
                ? items
                    .filter(x => (x.value || "").toLowerCase().includes(query))
                    .slice(0, 20)
                : items;

            // Set active option index:
            // - First item if results exist
            // - -1 if list is empty
            activeIndex = filtered.length ? 0 : -1;

            // The default highlight is not an explicit choice until the user navigates again.
            isNavigated = false;

            // Clear existing listbox content before rebuilding
            list.innerHTML = "";

            // Create a DOM option element for each filtered item
            filtered.forEach((item, i) => {
                const option = document.createElement("div");

                // Core styling hook
                option.classList.add("sqd-listbox--option");

                // Unique id used by aria-activedescendant
                option.id = `opt-${i}`;

                // Visible label
                option.textContent = item.value;

                // Tooltip / assistive description
                option.title = item.manifest.summary;

                // Accessibility role
                option.setAttribute("role", "option");

                // Mark selected option
                option.setAttribute("aria-selected", i === activeIndex);

                /**
                 * Handle option selection
                 *
                 * NOTE:
                 * `mousedown` is used instead of `click`
                 * to prevent input blur before selection completes
                 */
                option.addEventListener("mousedown", (e) => {
                    // Prevent default to avoid input losing focus before we can process the selection
                    e.preventDefault();

                    // Close the listbox immediately
                    list.style.display = "none";

                    // Apply selected value to input
                    input.value = item.value;

                    // Store summary as tooltip on the input
                    input.title = item.manifest.summary || "No summary available";

                    // Reset ARIA expanded and active states
                    input.setAttribute("aria-expanded", "false");
                    input.setAttribute("aria-activedescendant", "");

                    // Clear active index since list is now closed
                    activeIndex = -1;

                    // Notify external state handler
                    updateState(input.value, setCallback);
                });

                // Append option to the listbox container
                list.appendChild(option);
            });

            // Toggle listbox visibility and ARIA state
            if (filtered.length) {
                list.style.display = "block";

                // Indicate expanded state for assistive tech
                input.setAttribute("aria-expanded", "true");

                // Reference active option for screen readers
                input.setAttribute(
                    "aria-activedescendant",
                    activeIndex >= 0 ? `opt-${activeIndex}` : ""
                );
            } else {
                // Hide listbox if no results match
                list.style.display = "none";

                // Collapse listbox when no results exist
                input.setAttribute("aria-expanded", "false");
                input.setAttribute("aria-activedescendant", "");
            }
        });

        /**
         * Re-triggers the input filtering logic when the input gains focus.
         *
         * Purpose:
         * - Ensures the dropdown opens when the user clicks or tabs into the input
         * - Reuses the existing `input` event logic (no duplicated code)
         * - Keeps filtering behavior consistent between typing and focus
         *
         * Notes:
         * - Dispatching a synthetic `input` event allows the component
         *   to behave like a native datalist
         * - This is especially important when the input already contains a value
         */
        input.addEventListener("focus", () => {
            // Manually trigger the input handler to refresh the listbox
            input.dispatchEvent(new Event("input"));
        });

        /**
         * Handles keyboard navigation and interaction for the listbox.
         *
         * Supported keys:
         * - ArrowDown / ArrowUp → Move active selection
         * - Enter               → Commit active selection
         * - Escape              → Close listbox and reset state
         *
         * Accessibility:
         * - Maintains `aria-activedescendant` on the input
         * - Updates `aria-selected` on options
         * - Ensures active option stays visible via scroll management
         */
        input.addEventListener("keydown", onDataListKeyDown);

        // When free text is allowed, commit whatever is currently in the input on focus-out.
        // Option selection uses mousedown + preventDefault, so a click commits before blur;
        // a subsequent blur simply re-commits the same value, which is harmless.
        // Selection-only fields commit on focus-out only when the user cleared the input,
        // so removing a value is saved instead of returning when the editor is rebuilt.
        input.addEventListener("blur", () => {
            if (allowFreeText) {
                input.title = input.value || "Please select an option";
                updateState(input.value, setCallback);
                return;
            }

            // Skip non-empty input (selection is required) and values that are already cleared.
            const isCleared = input.value.trim() === "";
            if (!isCleared || committedValue === "") {
                return;
            }

            input.value = "";
            input.title = "Please select an option";
            updateState("", setCallback);
        });

        // Close if opened and clicking outside
        document.addEventListener("mousedown", (e) => {
            const dataList = document.querySelector(`#${escapedId}-datalist`)
            const isVisible = !!(
                dataList &&
                (dataList.offsetWidth ||
                    dataList.offsetHeight ||
                    dataList.getClientRects().length)
            );

            if (!isVisible) {
                return;
            }

            dataList.style.display = "none";
            input.setAttribute("aria-expanded", "false");
            input.setAttribute("aria-activedescendant", "");
            activeIndex = -1;
        });

        // If an external container is provided, append the entire field container to it
        if (options.container) {
            options.container.appendChild(fieldContainer);
        }

        /**
         * Return the container that now includes the new data list field.
         * - If an external container was specified, return that container.
         * - Otherwise, return the newly created field container.
         */
        return options.container ? options.container : fieldContainer;
    }

    /**
     * Renders error messages for a given step into the specified container.
     * 
     * @param {Object} options
     * @param {Object} options.step           - The step object containing context and errors
     * @param {string} options.step.id        - Unique identifier of the step
     * @param {Object} options.step.context   - Context object holding error details
     * @param {Object.<string, {title: string, description: string, level: string}>} options.step.context.errors
     *        The messages to show; a message with level "WRN" is a warning and gets the warning style.
     * @param {HTMLElement} options.container - The DOM element to render errors into
     * @param {Function} [setCallback]        - Optional callback function invoked with the error container
     *
     * @returns {HTMLElement|undefined} The updated container or the newly created error container
     */
    static newError(options, setCallback) {
        // Helper: build HTML string for a single message block. A warning keeps the error block's layout and
        // only adds the warning class, so the themes color it apart from an error.
        const newErrorMessage = (id, errorDetail) => {
            // Pick the block style and fallback title from the level, so a warning never reads as an error.
            const isWarning = errorDetail.level === 'WRN';
            const blockClass = isWarning
                ? 'sqd-error sqd-error--warning'
                : 'sqd-error';
            const defaultTitle = isWarning
                ? 'Warning'
                : 'Error';

            // Fall back to generic text when a validator left the title or description empty.
            const title = errorDetail.title || defaultTitle;
            const description = errorDetail.description || 'Something went wrong. Please try again later.';

            return `
        <div class="${blockClass}" data-g4-error-id="${id}">
            <div class="sqd-error-title">${title}</div>
            <div class="sqd-error-description">${description}</div>
        </div>`;
        };

        // Extract context and error keys safely
        const context = options.step?.context || {};
        const errorKeys = Object.keys(context.errors || {});

        // If there are no errors, nothing to render
        if (errorKeys.length === 0) {
            return;
        }

        // Build combined HTML for all errors
        let html = '';
        for (const key of errorKeys) {
            const errorDetail = context.errors[key];
            const messageId = `${options.step.id}_${key}`;
            html += newErrorMessage(messageId, errorDetail);
        }

        // Prepare the error container element
        const errorContainer = document.createElement('div');
        errorContainer.dataset.g4Role = `error`;

        // Insert all error blocks inside the container
        errorContainer.insertAdjacentHTML('beforeend', html);

        // Insert the error container into the DOM after the first existing child
        const refElement = options.container.firstElementChild;
        if (refElement) {
            refElement.after(errorContainer);
        } else {
            // Fallback: append if no reference child exists
            options.container.appendChild(errorContainer);
        }

        // If a callback is provided, call it with the error container reference
        if (typeof setCallback === 'function') {
            setCallback(errorContainer);
        }

        // Return the relevant container for chaining or further manipulation
        return options.container || errorContainer;
    }

    /**
     * Creates and appends a new key-value field to the specified container based on the provided options.
     * This field allows users to dynamically add multiple key-value pairs, with each pair consisting of:
     * - A key input
     * - A value input
     * - A remove button (available after additional pairs are added)
     *
     * The field invokes a callback function whenever its content changes, passing the current set of key-value pairs.
     *
     * @param {Object}       options                  - Configuration options for the key-value field.
     * @param {HTMLElement} [options.container]       - The DOM element to which the key-value field will be appended.
     * @param {string}       options.label            - The label identifier for the key-value field (converted from PascalCase to a space-separated format).
     * @param {string}      [options.title]           - The title attribute for the field container, often used for tooltips.
     * @param {Object}      [options.initialValue={}] - The initial set of key-value pairs. Defaults to an empty object.
     * @param {Function}     setCallback              - Callback function to handle updates to the key-value pairs.
     *
     * @returns {HTMLElement} The container element that includes the newly created key-value field.
     */
    static newKeyValueField(options, setCallback) {
        /**
         * Creates and appends a new key-value input row within the specified container.
         *
         * This function locates the input container using the provided `id` and,
         * if found, invokes the `newInput` function to add a new input row with default values.
         */
        const newInputCallback = (id, setCallback) => {
            // Select the input container within the controller section using the provided id
            const container = document.querySelector(`#${id}-controller > #${id}-input-container`);

            // If the container does not exist, exit the function without performing any action
            if (!container) {
                return;
            }

            // Create and return a new input row within the container by invoking the `newInput` function
            return newInput({ container }, setCallback);
        }

        /**
         * Creates a new key-value input row and appends it to the specified container.
         * Each row consists of a remove button, a key input field, and a value input field.
         * The remove button allows the user to delete the specific key-value pair.
         */
        const newInput = (options, setCallback) => {
            // Create a div element to serve as the row container for the key-value pair
            const row = document.createElement('div');
            const inputId = Utilities.newUid();
            row.dataset.g4Role = 'keyvalue';

            // Create the key input field
            const newKeyInput = document.createElement('input');
            newKeyInput.type = 'text';
            newKeyInput.value = options.key || '';
            newKeyInput.dataset.g4Role = 'key';
            newKeyInput.setAttribute('title', `Key: ${options.key || ''}`);
            newKeyInput.setAttribute('placeholder', 'Enter key');
            newKeyInput.setAttribute('name', `${inputId}-key`)

            // Create the value input field
            const newValueInput = document.createElement('input');
            newValueInput.type = 'text';
            newValueInput.value = options.value || '';
            newValueInput.dataset.g4Role = 'value';
            newValueInput.setAttribute('title', `Value: ${options.value || ''}`);
            newValueInput.setAttribute('placeholder', 'Enter value');
            newKeyInput.setAttribute('name', `${inputId}-value`)

            // Create the remove button to delete the key-value pair
            const removeButton = document.createElement('button');
            removeButton.type = 'button';
            removeButton.textContent = '-';
            removeButton.title = "Remove Key/Value Pair";
            removeButton.className = 'remove-button';

            // Define the click event handler for the remove button
            removeButton.addEventListener('click', () => {
                // Remove the current row from the container
                row.remove();

                // Find the closest parent container with the role "field"
                const fieldContainer = options.container.closest('[data-g4-role="field"]');

                // If a field container is found, locate the controller section
                if (fieldContainer) {
                    // Within the field container, find the controller section
                    const titleContainer = fieldContainer.querySelector('[data-g4-role="controller"]');

                    // Invoke the callback to handle the updated key-value pairs
                    callback(titleContainer, setCallback);
                }
            });

            // Append the remove button, key input, and value input to the row container
            row.appendChild(removeButton);
            row.appendChild(newKeyInput);
            row.appendChild(newValueInput);

            // Append the completed row to the specified container
            options.container.appendChild(row);

            // Return the newly created row element for potential further manipulation
            return row;
        }

        /**
         * Processes the key-value input rows within the specified container and invokes the callback with the current key-value pairs.
         *
         * This function performs the following steps:
         * 1. Selects all key-value input rows within the container.
         * 2. Iterates over each input row to extract and sanitize the key and value.
         * 3. Builds a dictionary of key-value pairs, excluding entries with empty keys.
         * 4. Updates the title attributes of the input fields to reflect their current values.
         * 5. Invokes the provided `setCallback` function with the resulting dictionary.
         */
        const callback = (container, setCallback) => {
            // Select all div elements with data-g4-role="keyvalue" within the container
            const inputs = container.querySelectorAll('div[data-g4-role="keyvalue"]');
            const inputArray = Array.from(inputs);

            // Reduce the array of input rows into a dictionary of key-value pairs
            const values = inputArray.reduce((dictionary, input) => {
                // Select the key input field within the current input row
                const keyInput = input.querySelector('input[data-g4-role="key"]');

                // Select the value input field within the current input row
                const valueInput = input.querySelector('input[data-g4-role="value"]');

                // Retrieve and trim the value from the key input field; default to an empty string if not found
                const key = keyInput ? keyInput.value.trim() : '';

                // Retrieve and trim the value from the value input field; default to an empty string if not found
                const value = valueInput ? valueInput.value.trim() : '';

                // If the key is not empty, add it to the dictionary with its corresponding value
                if (key !== '') {
                    dictionary[key] = value;
                }

                // Update the title attribute of the key input field to reflect the current key
                if (keyInput) keyInput.title = key;

                // Update the title attribute of the value input field to reflect the current value
                if (valueInput) valueInput.title = value;

                // Return the updated dictionary of key-value pairs
                return dictionary;
            }, {});

            // Invoke the provided callback function with the dictionary of key-value pairs
            if (typeof setCallback === 'function') {
                setCallback(values);
            }
        }

        // Generate a unique ID for the field and escape it for safe CSS usage
        const inputId = Utilities.newUid();
        const escapedId = CSS.escape(inputId);

        // Extract the initial key-value pairs from the options or default to an empty object
        const values = options.initialValue || {};
        const keys = Object.keys(values);

        // Determine if there is at least one key to populate the main key-value row
        const mainInputKey = keys.length > 0 ? keys.shift() : '';
        const mainKey = mainInputKey || '';
        const mainValue = mainInputKey ? values[mainInputKey] : '';

        // Convert the provided label from PascalCase to a more readable space-separated format
        const labelDisplayName = Utilities.convertPascalToSpaceCase(options.label);

        // Create the primary field container using a helper function
        const fieldContainer = newFieldContainer(inputId, labelDisplayName, options.title);

        // Select the controller container within the field container where elements will be added
        const controllerContainer = fieldContainer.querySelector('[data-g4-role="controller"]');

        // Prepare the initial HTML structure with:
        // 1. A "+" button to add new key-value pairs.
        // 2. A single key-value row if a main key-value pair is available.
        // 3. An empty container for additional rows.
        const html = `
        <div data-g4-role="keyvalue">
            <button type="button" title="Add Key/Value Pair">+</button>
            <input name="${inputId}-key" type="text" data-g4-role="key" title="Key: ${mainKey}" value="${mainKey}" />
            <input name="${inputId}-value" type="text" data-g4-role="value" title="Value: ${mainValue}" value="${mainValue}" />
        </div>
        <div id="${inputId}-input-container"></div>`;

        // Insert the constructed HTML into the controller container
        controllerContainer.insertAdjacentHTML('beforeend', html);

        // Select the "+" button from the newly inserted HTML
        const addButton = controllerContainer.querySelector('button');

        // Attach an onclick handler that creates a new key-value row when triggered
        addButton.addEventListener('click', () => newInputCallback(escapedId, setCallback));

        // Find the input container where subsequent key-value rows will be appended
        const inputContainer = fieldContainer.querySelector(`#${escapedId}-input-container`);

        // For each remaining key in the initial values, create additional key-value rows
        for (let i = 0; i < keys.length; i++) {
            const key = keys[i];
            const value = values[key];
            newInput({ container: inputContainer, key, value, index: i }, setCallback);
        }

        // Whenever an input event occurs (typing, etc.), process the updated field content
        fieldContainer.addEventListener('input', () => {
            callback(fieldContainer, setCallback);
        });

        // If a container is provided in options, append the field container to it
        if (options.container) {
            options.container.appendChild(fieldContainer);
        }

        // Return the container that holds the new key-value field
        return options.container ? options.container : fieldContainer;
    }

    /**
     * Creates and appends a new list (select) field to the specified container based on provided options.
     * The select field is populated with sorted items, each accompanied by a summary tooltip, and invokes a callback with the selected value upon input.
     *
     * @param {Object}                 options                    - Configuration options for the list field.
     * @param {HTMLElement}            [options.container]        - The DOM element to which the list field will be appended.
     * @param {string}                 options.label              - The identifier for the list field, used for data attributes and labeling.
     * @param {string}                 [options.title]            - The title attribute for the field container, often used for tooltips.
     * @param {string}                 [options.initialValue='']  - The initial selected value of the list field. Defaults to an empty string if not provided or invalid.
     * @param {string | Array<Object>} options.itemsSource - The source of items to populate the list.
     *   - If a string, it is used as a key to retrieve items from the `_cache` object.
     *   - If an array, it should contain objects with `name` and `description` properties.
     * @param {boolean}                [options.isReadonly=false] - Determines if the select field is read-only.
     * @param {Function}               setCallback                - Callback function to handle changes to the select field's value.
     *
     * @returns {HTMLElement} The container element that includes the newly created list field.
     *
     * @throws {Error} Throws an error if `itemsSource` is neither a string nor an array.
     */
    static newListField(options, setCallback) {
        /**
         * Processes the provided items source and returns a sorted object of items with their manifests.
         *
         * The function handles two types of `itemsSource`:
         * 1. **String**: Assumes `itemsSource` is a key to retrieve items from a cache (`_cache`).
         *    - Extracts the manifest key and summary for each item.
         *    - Defaults to 'No key available' and ['No summary available'] if properties are missing.
         * 2. **Array**: Assumes `itemsSource` is an array of item objects.
         *    - Extracts the name and description for each item.
         *    - Defaults to 'No name available' if the name property is missing.
         *
         * After processing, the function sorts the items alphabetically by their keys.
         */
        const getItems = (itemsSource) => {
            // Define a variable to hold the items after processing
            let items;

            // Check if itemsSource is a string
            if (typeof itemsSource === 'string') {
                // Retrieve items from the cache using the provided key
                // If the key does not exist in the cache, default to an empty object
                items = (itemsSource in _cache) ? _cache[itemsSource] : {};

                /**
                 * Transform the cached plugins, listed once each, into a structured object.
                 * - Each key is the bare key, or the qualified Namespace:Key name when namespaces share the key.
                 * - Each value contains the item's manifest with a summary.
                 */
                items = getCacheEntries(items).reduce((itemsByName, { name, model: item }) => {
                    // Safely access the manifest summary; default if unavailable
                    itemsByName[name] = {
                        manifest: {
                            summary: item?.manifest?.summary || ['No summary available']
                        }
                    };

                    return itemsByName;
                }, {});
            }
            // Check if itemsSource is an array
            else if (Array.isArray(itemsSource)) {
                /**
                 * Transform the array of items into a structured object.
                 * - Each key is derived from the item's name or defaults to 'No name available'.
                 * - Each value contains the item's manifest with a summary derived from the description.
                 */
                items = itemsSource.reduce((obj, item) => {
                    // Safely access the item's name; default if unavailable
                    const key = item.name || 'No name available';

                    // Safely access the item's description; default if unavailable
                    obj[key] = {
                        manifest: {
                            summary: item.description || 'No description available'
                        }
                    };

                    // Return the updated object
                    return obj;
                }, {});
            }
            // Reject unsupported item sources with a TypeError so callers can distinguish contract violations.
            else {
                throw new TypeError('Invalid itemsSource type. Must be a string or an array.');
            }

            /**
             * Sort the items alphabetically by their keys.
             * - Extracts the keys, sorts them, and reconstructs the items object in sorted order.
             */
            items = Object.keys(items)
                .sort((i, j) => i.localeCompare(j))
                .reduce((obj, key) => {
                    obj[key] = items[key];
                    return obj;
                }, {});

            // Return the sorted items object
            return items;
        };

        // Generate a unique identifier for the list field to ensure uniqueness in the DOM
        const inputId = Utilities.newUid();

        // Convert the label from PascalCase to a space-separated format for display purposes
        const labelDisplayName = options.label;

        // Process the items source to get a sorted items object
        const items = getItems(options.itemsSource);

        /**
         * Validate and sanitize the initial value.
         * If the initial value is not provided or is the string 'undefined', default it to an empty string.
         */
        options.initialValue = (!options.initialValue || options.initialValue === 'undefined')
            ? ''
            : options.initialValue;

        /**
         * Construct the HTML string for the select element with the necessary attributes.
         * - `title`: Tooltip text showing the current selected value or a prompt if none is selected.
         * - `type`: Specifies the input type as select.
         */
        let html = `
        <select name="${inputId}-select" title="${options.initialValue === '' ? 'Please select an option' : options.initialValue}"> 
            <option value="" disabled selected>-- Please select an option --</option>`;

        /**
         * Iterate over each key in the sorted items object to create corresponding option elements.
         * - Each option's value is the key.
         * - Each option's title attribute contains the summary for tooltip display.
         * - The displayed text is the key converted from PascalCase to space-separated format.
         */
        Object.keys(items).forEach(key => {
            const summary = items[key].manifest?.summary || ['No summary available'];
            html += `  <option value="${key}" title="${summary.join("\n")}">${convertPascalToSpaceCase(key)}</option>\n`;
        });

        // Close the select element
        html += '</select>';

        // Create a container for the field using a helper function, passing the unique ID, display label, and title
        const fieldContainer = newFieldContainer(inputId, labelDisplayName, options.title);

        // Select the specific sub-container within the field container where the select element will reside
        const controllerContainer = fieldContainer.querySelector('[data-g4-role="controller"]');

        // Insert the constructed HTML into the controller container at the end of its current content
        controllerContainer.insertAdjacentHTML('beforeend', html);

        // Retrieve the newly inserted select element for further manipulation
        const select = controllerContainer.querySelector('select');
        select.value = options.initialValue;

        /**
         * If a callback function is provided, add an event listener to handle input events.
         * - Updates the `title` attribute of the input to reflect its current value.
         * - Invokes the `setCallback` function with the new value whenever the input changes.
         */
        if (typeof setCallback === 'function') {
            fieldContainer.addEventListener('input', () => {
                select.title = select.value;
                setCallback(select.value);
            });
        }

        /**
         * If a container element is provided in the options, append the entire field container to it.
         * This allows for flexible placement of the new list field within the DOM.
         */
        if (options.container) {
            options.container.appendChild(fieldContainer);
        }

        /**
         * Return the container that now includes the new list field.
         * - If an external container was provided, return that container.
         * - Otherwise, return the newly created field container.
         */
        return options.container ? options.container : fieldContainer;
    }

    /**
     * Creates and appends a new name input field with autocomplete functionality to the specified container based on provided options.
     * The input field utilizes a datalist for alias suggestions and invokes a callback with the current value upon input.
     *
     * @param {Object}        options                    - Configuration options for the name field.
     * @param {HTMLElement}   [options.container]        - The DOM element to which the name field will be appended.
     * @param {string}        options.label              - The identifier for the name field, used for data attributes and labeling.
     * @param {string}        [options.title]            - The title attribute for the field container, often used for tooltips.
     * @param {string|number} [options.initialValue='']  - The initial value of the input field. Defaults to an empty string if not provided or invalid.
     * @param {Object}        options.step               - An object containing step-related configurations.
     * @param {string}        options.step.pluginName    - The plugin name to be used as a default alias.
     * @param {Array<string>} [options.step.aliases]     - An array of alias strings to be suggested in the datalist.
     * @param {boolean}       [options.isReadonly=false] - Determines if the input field is read-only.
     * @param {Function}      setCallback                - Callback function to handle changes to the input field's value.
     *
     * @returns {HTMLElement} The container element that includes the newly created name field.
     */
    static newNameField(options, setCallback) {
        // Generate a unique identifier for the input field to ensure uniqueness in the DOM.
        const inputId = Utilities.newUid();

        // Extract aliases from the step configuration if available.
        const aliases = options.step.aliases;

        // Convert the plugin name from PascalCase to a space-separated format for display purposes.
        const pluginName = Utilities.convertPascalToSpaceCase(options.step.pluginName);

        // Convert the label from PascalCase to a space-separated format for display purposes.
        const labelDisplayName = options.label;

        /**
         * Validate and sanitize the initial value.
         * If the initial value is not provided, is NaN, or is the string 'undefined', default it to an empty string.
         */
        options.initialValue = (!options.initialValue || options.initialValue === 'undefined')
            ? ''
            : options.initialValue;

        /**
         * Construct the HTML string for the input element with the necessary attributes.
         * - `list`             : Associates the input with a datalist for autocomplete suggestions.
         * - `data-g4-attribute`: Custom data attribute for identifying the field.
         * - `title`            : Tooltip text showing the current value or a prompt if empty.
         * - `type`             : Specifies the input type as text.
         * - `spellcheck`       : Disables spell checking for the input field.
         * - `value`            : Sets the initial value of the input field.
         */
        let html = `
        <input 
            list="${inputId}-aliases" 
            data-g4-attribute="${options.label}" 
            title="${options.initialValue === '' ? 'Please select a different alias' : options.initialValue}" 
            type="text" 
            spellcheck='false'
            value='${options.initialValue}' />`;

        /**
         * If aliases are provided, construct a datalist with options for autocomplete suggestions.
         * The datalist includes the plugin name as a default option and any additional aliases.
         */
        if (aliases && aliases.length > 0) {
            html += `
            <datalist id="${inputId}-aliases">
                <option value="${pluginName}" label="${options.step.pluginName}">${pluginName}</option>\n`;

            // Iterate over each alias to create corresponding datalist options.
            aliases.forEach(alias => {
                const formattedAlias = Utilities.convertPascalToSpaceCase(alias);
                html += `  <option value="${formattedAlias}" label="${alias}">${formattedAlias}</option>\n`;
            });

            html += '</datalist>';
        }

        // Create a container for the field using a helper function, passing the unique ID, display label, and title.
        const fieldContainer = newFieldContainer(inputId, labelDisplayName, options.title);

        // Select the specific sub-container within the field container where the input element will reside.
        const controllerContainer = fieldContainer.querySelector('[data-g4-role="controller"]');

        // Insert the constructed HTML into the controller container at the end of its current content.
        controllerContainer.insertAdjacentHTML('beforeend', html);

        // Retrieve the newly inserted input element for further manipulation.
        const input = controllerContainer.querySelector('input');

        /**
         * If the `isReadonly` option is true, set the `readonly` attribute on the input element
         * to prevent user modification.
         */
        if (options.isReadonly) {
            input.setAttribute('readonly', 'readonly');
        }

        /**
         * If a callback function is provided, add an event listener to handle input events.
         * - Updates the `title` attribute of the input to reflect its current value.
         * - Invokes the `setCallback` function with the new value whenever the input changes.
         */
        if (typeof setCallback === 'function') {
            fieldContainer.addEventListener('input', () => {
                input.title = input.value;
                setCallback(input.value);
            });
        }

        /**
         * If a container element is provided in the options, append the entire field container to it.
         * This allows for flexible placement of the new name field within the DOM.
         */
        if (options.container) {
            options.container.appendChild(fieldContainer);
        }

        /**
         * Return the container that now includes the new name field.
         * - If an external container was provided, return that container.
         * - Otherwise, return the newly created field container.
         */
        return options.container ? options.container : fieldContainer;
    }

    /**
     * Creates and appends a new number input field to the specified container based on provided options.
     * The input field handles numeric values with specified steps and invokes a callback with the current value upon input.
     *
     * @param {Object}        options                    - Configuration options for the number field.
     * @param {HTMLElement}   [options.container]        - The DOM element to which the number field will be appended.
     * @param {string}        options.label              - The identifier for the number field, used for data attributes and labeling.
     * @param {string}        [options.title]            - The title attribute for the field container, often used for tooltips.
     * @param {number|string} [options.initialValue='']  - The initial value of the number input. Defaults to an empty string if not provided or invalid.
     * @param {number}        [options.step=1]           - The increment step for the number input.
     * @param {boolean}       [options.isReadonly=false] - Determines if the number input is read-only.
     * @param {Function}      setCallback                - Callback function to handle changes to the number field's value.
     *
     * @returns {HTMLElement} The container element that includes the newly created number field.
     */
    static newNumberField(options, setCallback) {
        // Generate a unique identifier for the number input to ensure uniqueness in the DOM.
        const inputId = Utilities.newUid();

        // Convert the label from PascalCase to a space-separated format for display purposes.
        const labelDisplayName = options.label;

        /**
         * Validate and sanitize the initial value.
         * If the initial value is not provided, is NaN, or is the string 'undefined', default it to an empty string.
         */
        options.initialValue = (!options.initialValue || Number.isNaN(Number(options.initialValue)) || options.initialValue === 'undefined')
            ? ''
            : options.initialValue;

        // The field label as a test id prefix ("Load Timeout" becomes "load-timeout"). Linear: one negated class, one quantifier.
        const testIdSeparatorPattern = /[^a-z0-9]+/;
        const testId = `${options.label ?? ''}`
            .toLowerCase()
            .split(testIdSeparatorPattern)
            .filter((word) => word !== '')
            .join('-');

        /**
         * Construct the HTML string for the input element with the necessary attributes.
         * The input is dressed by <g4-number-input>, which adds the themed up/down steppers in place of
         * the browser's native spinners; the input keeps its id, value, and listeners.
         * - `id`               : Unique identifier for the input.
         * - `data-g4-attribute`: Custom data attribute for identifying the field.
         * - `title`            : Tooltip text showing the current value.
         * - `type`             : Specifies the input type as number.
         * - `step`             : Defines the legal number intervals for the input (and for the steppers).
         * - `value`            : Sets the initial value of the input field.
         */
        const html = `
        <g4-number-input test-id="${testId || 'number-input'}">
            <input
                id="${inputId}"
                data-g4-attribute="${options.label}"
                title="${options.initialValue}"
                type="number"
                step="${options.step || 1}"
                value="${options.initialValue}" />
        </g4-number-input>`;

        // Create a container for the field using a helper function, passing the unique ID, display label, and title.
        const fieldContainer = newFieldContainer(inputId, labelDisplayName, options.title);

        // Select the specific sub-container within the field container where the input element will reside.
        const controllerContainer = fieldContainer.querySelector('[data-g4-role="controller"]');

        // Insert the input HTML into the controller container at the end of its current content.
        controllerContainer.insertAdjacentHTML('beforeend', html);

        // Retrieve the newly inserted input element for further manipulation.
        const input = controllerContainer.querySelector('input');

        /**
         * If the `isReadonly` option is true, set the `readonly` attribute on the input element
         * to prevent user modification.
         */
        if (options.isReadonly) {
            input.setAttribute('readonly', 'readonly');
        }

        /**
         * If a callback function is provided, add an event listener to handle input events.
         * - Updates the `title` attribute of the input to reflect its current value.
         * - Invokes the `setCallback` function with the new value whenever the input changes.
         */
        if (typeof setCallback === 'function') {
            fieldContainer.addEventListener('input', () => {
                input.title = input.value;
                setCallback(input.value);
            });
        }

        /**
         * If a container element is provided in the options, append the entire field container to it.
         * This allows for flexible placement of the new number field within the DOM.
         */
        if (options.container) {
            options.container.appendChild(fieldContainer);
        }

        /**
         * Return the container that now includes the new number field.
         * - If an external container was provided, return that container.
         * - Otherwise, return the newly created field container.
         */
        return options.container ? options.container : fieldContainer;
    }

    /**
     * Creates and appends a new string input field (textarea) to the specified container based on provided options.
     * The textarea dynamically adjusts its height based on content, numbers its lines, and invokes a callback with the
     * current value upon input. Its Expand button opens the same text in a large editor (<g4-expand-editor>), where
     * every edit is copied back to the field as it is typed.
     *
     * @param {Object}        options                    - Configuration options for the string field.
     * @param {HTMLElement}   [options.container]        - The DOM element to which the string field will be appended.
     * @param {string}        options.label              - The identifier for the string field, used for data attributes and labeling.
     * @param {string}        [options.title]            - The title attribute for the field container, often used for tooltips.
     * @param {string|number} [options.initialValue='']  - The initial value of the textarea. Defaults to an empty string if not provided or invalid.
     * @param {string}        [options.editorType]       - 'json' when the value is always JSON: the large editor then offers
     *                                                     Check & Format and an error line. Other fields get them when their
     *                                                     text starts with { or [. An invalid value is still saved.
     * @param {boolean}       [options.isBase64Enabled=true] - Determines whether the Base64 representation toggle is displayed.
     * @param {boolean}       [options.isBase64Encoded=false] - Indicates whether the initial value is already Base64 encoded.
     * @param {boolean}       [options.isReadonly=false] - Determines if the textarea is read-only; the large editor is read-only too.
     * @param {Function}      setCallback                - Callback invoked with the value and current Base64 state when the field changes.
     *
     * @returns {HTMLElement} The container element that includes the newly created string field.
     */
    static newStringField(options, setCallback) {
        // Enable Base64 controls by default so existing callers retain their current field behavior.
        const isBase64Enabled = options.isBase64Enabled !== false;

        // Track the explicit representation state independently from whether its conversion control is displayed.
        let isBase64Encoded = options.isBase64Encoded === true;

        // The Base64 switches that show the representation: the field header's, and the large editor's while it is open.
        const base64ToggleInputs = [];

        // The large editor while it is open; it mirrors the field's text and representation.
        let expandEditor = null;

        // Runs of characters that cannot appear in a test id. Linear: one negated class, one quantifier.
        const testIdSeparatorPattern = /[^a-z0-9]+/;

        /**
         * Converts a field label to a test id prefix ("Invocation Interval (ms)" becomes "invocation-interval-ms").
         *
         * @param {string} label - The field label.
         * @returns {string} The lowercase kebab-case prefix.
         */
        const convertToTestId = (label) => {
            return `${label ?? ''}`
                .toLowerCase()
                .split(testIdSeparatorPattern)
                .filter((word) => word !== '')
                .join('-');
        };

        /**
         * Adjusts the textarea size dynamically based on its content.
         *
         * @param {HTMLTextAreaElement} textarea - The textarea element to resize and process.
         */
        const updateTextareaLayout = (textarea) => {
            // Update the text box first: a horizontal scroll bar adds room under the text, which the height
            // measured below must include, so the last line never sits under the bar.
            textarea.closest('g4-text-box')?.refresh();

            // Reset the height to 'auto' to recalculate the required height based on content.
            textarea.style.height = 'auto';

            // Calculate the scroll height, which represents the full height of the content.
            const contentHeight = textarea.scrollHeight;

            // Get the computed styles of the textarea to determine line height and minimum height.
            const computedStyle = window.getComputedStyle(textarea);
            const lineHeight = Number.parseFloat(computedStyle.lineHeight);
            const minHeight = Number.parseFloat(computedStyle.minHeight);

            // Define the maximum number of lines the textarea can expand to before enabling scroll.
            const maxLines = 8;
            const maxHeight = lineHeight * maxLines;

            if (contentHeight <= maxHeight) {
                // If the content height is within the maximum allowed height:

                // Set the textarea height to the content height or minimum height, whichever is greater.
                textarea.style.height = contentHeight > minHeight ? `${contentHeight}px` : `${minHeight}px`;

                // Hide the vertical scrollbar since content fits within the textarea.
                textarea.style.overflowY = 'hidden';
                // If the content exceeds the maximum allowed height:
            } else {
                // Set the textarea height to the maximum height.
                textarea.style.height = `${maxHeight}px`;

                // Enable the vertical scrollbar to allow scrolling through content.
                textarea.style.overflowY = contentHeight === 0 ? 'hidden' : 'scroll';
            }
        };

        /**
         * Applies the current value to the field presentation and notifies its owner.
         *
         * @param {HTMLTextAreaElement} textarea - The textarea whose current value should be published.
         */
        const updateStringFieldValue = (textarea) => {
            // Keep validation, tooltip text, and dynamic sizing aligned with the accepted value.
            textarea.setCustomValidity('');
            textarea.title = textarea.value;
            updateTextareaLayout(textarea);

            // Renumber the gutter, because a value set in code (editor, Base64 switch) raises no input event.
            textBoxElement.refresh?.();

            // Publish both the value and its explicit representation state without breaking one-argument callbacks.
            if (typeof setCallback === 'function') {
                setCallback(textarea.value, { isBase64Encoded });
            }
        };

        /**
         * Tests whether the large editor should offer its JSON tools for the current value.
         *
         * @returns {boolean} True for readable JSON: a field marked as JSON, or text that starts with { or [.
         */
        const testJsonValue = () => {
            // Encoded text is never readable JSON; the tools return when the value is decoded.
            if (isBase64Encoded) {
                return false;
            }

            if (options.editorType === 'json') {
                return true;
            }

            const text = textareaElement.value.trimStart();

            return text.startsWith('{') || text.startsWith('[');
        };

        /**
         * Shows the current representation on every Base64 switch, with the action each would take next.
         */
        const updateBase64Toggles = () => {
            const actionLabel = isBase64Encoded
                ? 'Decode Base64 value'
                : 'Encode value as Base64';

            for (const toggleInputElement of base64ToggleInputs) {
                toggleInputElement.checked = isBase64Encoded;
                toggleInputElement.setAttribute('aria-label', actionLabel);
                toggleInputElement.closest('label').title = actionLabel;
            }
        };

        /**
         * Converts the field when the user changes a Base64 switch (in the field header or in the editor).
         *
         * @param {HTMLInputElement} toggleInputElement - The switch the user changed.
         */
        const setBase64Representation = (toggleInputElement) => {
            const isRequestedBase64Encoded = toggleInputElement.checked;

            // Convert only in the direction selected by the explicit switch state so content is never auto-detected.
            try {
                textareaElement.value = isRequestedBase64Encoded
                    ? Utilities.convertToBase64(textareaElement.value)
                    : Utilities.convertFromBase64(textareaElement.value);
            } catch {
                // Restore the prior mode when decoding fails so invalid input is never discarded or mislabeled.
                toggleInputElement.checked = isBase64Encoded;
                toggleInputElement.setCustomValidity('The value is not valid Base64-encoded UTF-8 text.');
                toggleInputElement.reportValidity();
                return;
            }

            // Commit the new representation only after conversion succeeds, including for read-only textareas.
            isBase64Encoded = isRequestedBase64Encoded;
            toggleInputElement.setCustomValidity('');
            updateBase64Toggles();
            updateStringFieldValue(textareaElement);

            // An open editor shows the converted text; its JSON tools apply only to readable text.
            if (expandEditor) {
                expandEditor.setText(textareaElement.value);
                expandEditor.setJsonMode(testJsonValue());
            }
        };

        /**
         * Creates a Base64 switch that shows and changes the field's representation.
         *
         * @param {Object} toggleOptions - Identifiers of the new switch.
         * @param {string} toggleOptions.role - Value of data-g4-role.
         * @param {string} toggleOptions.testId - Value of the input's data-test-id.
         * @param {string} toggleOptions.toggleId - Id of the switch input.
         * @returns {HTMLLabelElement} The switch, kept in step with every other switch of the field.
         */
        const newBase64Toggle = (toggleOptions) => {
            // Reproduce the settings-component checkbox slider while keeping native keyboard and form semantics.
            const base64ToggleElement = document.createElement('label');
            base64ToggleElement.classList.add('sqd-base64-toggle');
            base64ToggleElement.dataset.g4Role = toggleOptions.role;

            const base64ToggleTextElement = document.createElement('span');
            base64ToggleTextElement.classList.add('sqd-base64-toggle__label');
            base64ToggleTextElement.textContent = 'Base64';

            const base64ToggleInputElement = document.createElement('input');
            base64ToggleInputElement.type = 'checkbox';
            base64ToggleInputElement.id = toggleOptions.toggleId;
            base64ToggleInputElement.classList.add('sqd-base64-toggle__input');
            base64ToggleInputElement.dataset.testId = toggleOptions.testId;

            const base64ToggleSwitchElement = document.createElement('span');
            base64ToggleSwitchElement.classList.add('sqd-base64-toggle__switch');
            base64ToggleSwitchElement.setAttribute('aria-hidden', 'true');

            // Assemble the switch, then show the current representation on it and on every other switch.
            base64ToggleElement.append(
                base64ToggleTextElement,
                base64ToggleInputElement,
                base64ToggleSwitchElement
            );
            base64ToggleInputs.push(base64ToggleInputElement);
            updateBase64Toggles();

            // Keep the Base64 action available for read-only fields because representation changes are still intentional.
            base64ToggleInputElement.addEventListener('change', () => {
                setBase64Representation(base64ToggleInputElement);
            });

            return base64ToggleElement;
        };

        /**
         * Adds the Base64 representation switch to the field header, next to the help icon.
         *
         * @param {HTMLElement} fieldContainer - Container that owns the field header.
         */
        const addBase64Toggle = (fieldContainer) => {
            // Group the representation switch with the help icon so both controls remain together in the field header.
            const helpIconElement = fieldContainer.querySelector('.sqd-help-icon-container');
            const labelActionsElement = document.createElement('span');
            labelActionsElement.classList.add('sqd-label-actions');

            const base64ToggleElement = newBase64Toggle({
                role: 'base64-toggle',
                testId: `${testId}-base64-toggle`,
                toggleId: `${inputId}-base64-toggle`
            });

            helpIconElement.before(labelActionsElement);
            labelActionsElement.append(base64ToggleElement, helpIconElement);
        };

        /**
         * Opens the field's text in the large editor when the Expand button is clicked.
         */
        const onTextBoxExpand = () => {
            // The editor shows the field's text and, for a Base64 field, its own copy of the switch.
            const editor = document.createElement('g4-expand-editor');
            const editorBase64ToggleElement = isBase64Enabled
                ? newBase64Toggle({
                    role: 'editor-base64-toggle',
                    testId: `${testId}-expand-editor-base64-toggle`,
                    toggleId: `${inputId}-editor-base64-toggle`
                })
                : null;

            // The editor follows the field as it is now, not as it was created: a field that was locked later
            // (a read-only view of the step) opens a read-only editor, and a locked switch stays locked there.
            const isFieldLocked = options.isReadonly === true || textareaElement.readOnly;
            const isBase64Locked = base64ToggleInputs.some((toggleInput) => toggleInput.disabled);

            if (editorBase64ToggleElement && isBase64Locked) {
                editorBase64ToggleElement.querySelector('input').disabled = true;
            }

            /**
             * Copies every editor edit to the field through its normal publication path.
             *
             * @param {CustomEvent} event - The editor's g4-input event.
             */
            const onEditorInput = (event) => {
                textareaElement.value = event.detail.value;
                updateStringFieldValue(textareaElement);
            };

            /**
             * Forgets the closed editor and its switch, so they no longer mirror the field.
             */
            const onEditorClose = () => {
                const index = base64ToggleInputs.indexOf(editorBase64ToggleElement?.querySelector('input'));

                if (index !== -1) {
                    base64ToggleInputs.splice(index, 1);
                }

                expandEditor = null;
            };

            // Open the editor titled after the field, where the caret was, and give focus back to the field on close.
            editor.setAttribute('editor-title', labelDisplayName);
            editor.setAttribute('test-id', `${testId}-expand-editor`);
            editor.addEventListener('g4-input', onEditorInput);
            expandEditor = editor;
            editor.open({
                focusReturnElement: textareaElement,
                isJson: testJsonValue(),
                isReadonly: isFieldLocked,
                selectionEnd: textareaElement.selectionEnd,
                selectionStart: textareaElement.selectionStart,
                text: textareaElement.value,
                tools: editorBase64ToggleElement ? [editorBase64ToggleElement] : []
            });
            editor.closest('g4-modal')?.addEventListener('g4-close', onEditorClose);
        };

        // Generate a unique identifier for the textarea to ensure uniqueness in the DOM.
        const inputId = Utilities.newUid();

        // Convert the label from PascalCase to a space-separated format for display purposes.
        const labelDisplayName = options.label;

        // Every part of the field gets a test id under the label's name.
        const testId = `${convertToTestId(options.label)}-string-field`;

        /**
         * Validate and sanitize the initial value.
         * If the initial value is not provided, is NaN, or is the string 'undefined', default it to an empty string.
         */
        options.initialValue = (!options.initialValue || options.initialValue === 'undefined')
            ? ''
            : options.initialValue;

        // Create a textarea element dynamically.
        const textareaElement = document.createElement('textarea');

        // Set necessary attributes for the textarea.
        textareaElement.setAttribute('id', inputId);
        textareaElement.setAttribute('rows', '1');                        // Start with a single row; height will adjust dynamically.
        textareaElement.setAttribute('wrap', 'off');                      // Disable text wrapping to allow horizontal scrolling if needed.
        textareaElement.dataset.g4Attribute = options.label;              // Custom data attribute for identification.
        textareaElement.dataset.testId = `${testId}-textarea`;            // Stable test id for the field's text.
        textareaElement.setAttribute('spellcheck', 'false');              // Disable spell checking.
        textareaElement.setAttribute('title', options.initialValue);      // Tooltip displaying the current value.
        textareaElement.value = options.initialValue;                     // Set the initial value of the textarea.

        // Dress the textarea with line numbers and an Expand button that opens the large editor.
        const textBoxElement = document.createElement('g4-text-box');
        textBoxElement.setAttribute('test-id', testId);
        textBoxElement.append(textareaElement);

        textBoxElement.addEventListener('g4-expand', onTextBoxExpand);

        // Create a container for the field using a helper function, passing the unique ID, display label, and title.
        const fieldContainer = newFieldContainer(inputId, labelDisplayName, options.title);

        // Add the optional representation control without disturbing the textarea or its help action when disabled.
        if (isBase64Enabled) {
            addBase64Toggle(fieldContainer);
        }

        // Escape the inputId to safely use it in a CSS selector.
        const escapedId = CSS.escape(inputId);

        // Select the specific sub-container within the field container where the textarea will reside.
        const controllerContainer = fieldContainer.querySelector(`#${escapedId}-controller`);

        // Append the text box (and the textarea inside it) to the controller container.
        controllerContainer.appendChild(textBoxElement);

        // If the textarea should be read-only, set the 'readonly' attribute.
        if (options.isReadonly) {
            textareaElement.setAttribute('readonly', 'readonly');
        }

        const onTextareaInput = () => {
            // Publish after the browser applies paste, cut, drop, or keyboard changes to the textarea.
            updateStringFieldValue(textareaElement);
        };

        textareaElement.addEventListener('input', onTextareaInput);

        // If a container element is provided in the options, append the entire field container to it.
        if (options.container) {
            options.container.appendChild(fieldContainer);
        }

        /**
         * Return the container that now includes the new string field.
         * - If an external container was provided, return that container.
         * - Otherwise, return the newly created field container.
         */
        return options.container ? options.container : fieldContainer;
    }

    /**
     * Creates and appends a checkbox-based toggle field that uses the established editor switch appearance.
     *
     * @param {Object}         options                      - Configuration options for the switch field.
     * @param {HTMLElement}    [options.container]          - The DOM element to which the switch field will be appended.
     * @param {string}         options.label                - The identifier for the switch field, used for data attributes and labeling.
     * @param {string}         [options.title]              - The title attribute for the field container, often used for tooltips.
     * @param {boolean|string} [options.initialValue=false] - The initial state as a boolean or lowercase boolean string.
     * @param {Function}       setCallback                  - Callback function to handle changes to the switch field's value.
     *
     * @returns {HTMLElement} The container element that includes the newly created switch field.
     */
    static newSwitchField(options, setCallback) {
        // Normalize the supported boolean representations so persisted string values select the correct state.
        const inputId = Utilities.newUid();
        const labelDisplayName = options.label;
        const isInitiallyEnabled = options.initialValue === true || options.initialValue === 'true';

        // Reuse the established Base64 slider structure so boolean fields share its appearance without CSS changes.
        const fieldContainer = newFieldContainer(inputId, labelDisplayName, options.title);
        const controllerContainer = fieldContainer.querySelector('[data-g4-role="controller"]');
        const toggleElement = document.createElement('label');
        const toggleInputElement = document.createElement('input');
        const toggleSwitchElement = document.createElement('span');

        toggleElement.classList.add('sqd-base64-toggle');
        toggleElement.dataset.g4Role = 'switch-toggle';

        toggleInputElement.classList.add('sqd-base64-toggle__input');
        toggleInputElement.id = `${inputId}-switch`;
        toggleInputElement.name = `${inputId}-switch`;
        toggleInputElement.type = 'checkbox';
        toggleInputElement.checked = isInitiallyEnabled;
        toggleInputElement.dataset.g4Attribute = options.label;

        toggleSwitchElement.classList.add('sqd-base64-toggle__switch');
        toggleSwitchElement.setAttribute('aria-hidden', 'true');

        /**
         * Synchronizes native input state and accessible action text after initialization and each user change.
         *
         * @returns {string} The lowercase string contract expected by existing switch-field consumers.
         */
        const updateSwitchState = () => {
            const switchValue = toggleInputElement.checked ? 'true' : 'false';
            const actionLabel = toggleInputElement.checked
                ? `Deactivate ${labelDisplayName}`
                : `Activate ${labelDisplayName}`;

            toggleInputElement.value = switchValue;
            toggleElement.title = actionLabel;
            toggleInputElement.setAttribute('aria-label', actionLabel);

            return switchValue;
        };

        /**
         * Commits a user-selected state while preserving the existing string callback contract.
         */
        const onSwitchChange = () => {
            const switchValue = updateSwitchState();

            if (typeof setCallback === 'function') {
                setCallback(switchValue);
            }
        };

        // Assemble the native checkbox before wiring its lifecycle so label clicks and keyboard input work normally.
        toggleElement.append(toggleInputElement, toggleSwitchElement);
        controllerContainer.appendChild(toggleElement);
        updateSwitchState();

        toggleInputElement.addEventListener('change', onSwitchChange);

        // Attach the completed field only when a host was provided, preserving the method's existing return behavior.
        if (options.container) {
            options.container.appendChild(fieldContainer);
        }

        return options.container ? options.container : fieldContainer;
    }

    /**
     * Creates and returns a new text input field based on the provided options.
     *
     * @param {Object}      options                    - Configuration options for the text field.
     * @param {string}      options.label              - The label identifier for the text field.
     * @param {string}      [options.initialValue]     - The initial value to populate the text field.
     * @param {string}      [options.title]            - The title attribute for the field container, often used for tooltips.
     * @param {boolean}     [options.isReadonly=false] - Determines if the text field is read-only.
     * @param {HTMLElement} [options.container]        - The DOM element to which the text field will be appended.
     * @param {Function}    setCallback                - Callback function to handle changes to the text field's value.
     *
     * @returns {HTMLElement} The container element that includes the newly created text field.
     */
    static newTextField(options, setCallback) {

        // Generate a unique identifier for the input field to ensure uniqueness in the DOM
        const inputId = Utilities.newUid();

        // Convert the label from PascalCase to a space-separated format for display purposes
        const labelDisplayName = options.label;

        /**
         * Validate and sanitize the initial value.
         * If the initial value is not provided, not a number, or undefined, default it to an empty string.
         */
        options.initialValue = (!options.initialValue || options.initialValue === 'undefined')
            ? ''
            : options.initialValue;

        /**
         * Construct the HTML string for the input element with the necessary attributes.
         * - `data-g4-attribute`: Custom data attribute for identifying the field.
         * - `title`            : Tooltip text showing the current value.
         * - `type`             : Specifies the input type as text.
         * - `spellcheck`       : Disables spell checking for the input field.
         * - `value`            : Sets the initial value of the input field.
         */
        const html = `
        <input 
            data-g4-attribute="${options.label}" 
            title="${options.initialValue}" 
            type="text" 
            spellcheck="false"
            value="${options.initialValue}" />`;

        // Create a container for the field using a helper function, passing the unique ID, display label, and title
        const fieldContainer = newFieldContainer(inputId, labelDisplayName, options.title);

        // Select the specific sub-container within the field container where the input element will reside
        const controllerContainer = fieldContainer.querySelector('[data-g4-role="controller"]');

        // Insert the input HTML into the controller container at the end of its current content
        controllerContainer.insertAdjacentHTML('beforeend', html);

        // Retrieve the newly inserted input element for further manipulation
        const input = controllerContainer.querySelector('input');

        /**
         * If the `isReadonly` option is true, set the `readonly` attribute on the input element
         * to prevent user modification.
         */
        if (options.isReadonly) {
            input.setAttribute('readonly', 'readonly');
        }

        /**
         * Add an event listener to the field container that listens for input events.
         * - Updates the `title` attribute of the input to reflect its current value.
         * - Invokes the `setCallback` function with the new value whenever the input changes.
         */
        if (typeof setCallback === 'function') {
            fieldContainer.addEventListener('input', () => {
                input.title = input.value;
                setCallback(input.value);
            });
        }

        /**
         * If a container element is provided in the options, append the entire field container to it.
         * This allows for flexible placement of the new text field within the DOM.
         */
        if (options.container) {
            options.container.appendChild(fieldContainer);
        }

        /**
         * Return the container that now includes the new text field.
         * - If an external container was provided, return that container.
         * - Otherwise, return the newly created field container.
         */
        return options.container ? options.container : fieldContainer;
    }

    /**
     * Creates and appends a new title section to the specified container.
     *
     * This section includes a main title, a subtitle, and a hint icon that toggles additional help text.
     *
     * @param {Object}      options              - Configuration options for the title section.
     * @param {HTMLElement} options.container    - The DOM element to which the new title section will be appended.
     * @param {string}      options.titleText    - The main title text to be displayed as an `<h2>` element.
     * @param {string}      options.subTitleText - The subtitle text to be displayed within a `<span>` element with the class "subtitle".
     * @param {string}      options.helpText     - The help text to be displayed when the hint icon is clicked.
     * @returns {HTMLElement} - The parent container with the appended title section.
     */
    static newTitle(options) {
        /**
         * Toggles a hint text element inside a specified container.
         * If the hint text element already exists, it is removed. Otherwise, a new one is created and added.
         */
        const switchHint = (hintContainer, hintText) => {
            // Query for an existing hint text element within the hintContainer.
            let hintElement = hintContainer.querySelector('div.sqd-help-text');

            // If the hint text element already exists, remove it and exit the function.
            if (hintElement) {
                hintElement.remove();
                return;
            }

            // Create a new hint text element if it doesn't already exist.
            hintElement = document.createElement('div');
            hintElement.classList.add('sqd-help-text'); // Add the 'sqd-help-text' class for styling.
            hintElement.innerHTML = hintText;       // Set the provided hint text as the content.

            // Append the newly created hint text element to the hintContainer.
            hintContainer.appendChild(hintElement);
        };

        // Set default value for helpText if not provided.
        options.helpText = options.helpText || 'Help text not provided.';

        // Create a new div element to contain the title and subtitle.
        const titleContainer = document.createElement('div');
        titleContainer.dataset.g4Role = 'title';

        // Define the HTML structure for the title, subtitle, and hint icon.
        const html = `
        <div class="sqd-title sqd-label--with-help-icon">
            ${options.titleText}
            <span class="sqd-help-icon-container" tabindex="0" title="More Information" role="img" aria-label="More Information">
                <svg viewBox="0 -960 960 960" class="sqd-help-icon" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
                    <path d="M419-334q1-87 20.5-129t65.5-76q39-31 57.5-61.109T581-666q0-39-25.5-64.5T486-756q-46 0-75 26t-43 67l-120-52q27-74 87-120.5T485.756-882q109.228 0 168.236 62.148Q713-757.703 713-669q0 60-21 105.5T625-478q-46 40-57 65.5T557-334H419Zm66.788 282Q447-52 420-79t-27-65.496q0-38.495 26.92-65.5Q446.841-237 485.92-237 525-237 552-209.996q27 27.005 27 65.5Q579-106 551.788-79q-27.213 27-66 27Z"></path>
                </svg>
            </span>
        </div>
        <span class="sqd-subtitle">${options.subTitleText}</span>
        <div data-g4-role="summary"></div>`;

        // Insert the HTML structure into the title container.
        titleContainer.insertAdjacentHTML('beforeend', html);

        // Select the hint icon element to attach the click event listener.
        const iconElement = titleContainer.querySelector('[role="img"]');

        // Select the hint container where the hint text will be toggled.
        const hintContainer = titleContainer.querySelector('[data-g4-role="summary"]');

        // Add event listener to the hint icon to toggle the hint text on click.
        iconElement.addEventListener('click', () => switchHint(hintContainer, options.helpText));

        // Append the populated title container to the provided parent container if specified.
        if (options.container) {
            options.container.appendChild(titleContainer);
        }

        // Return the updated container for potential further use by the calling code.
        return options.container ? options.container : titleContainer;
    }
}
