class Utilities {
    /**
     * Determines whether a given value is an object.
     *
     * This function checks if the provided value is an object, which includes
     * objects, arrays, and functions. It explicitly excludes `null` and all
     * primitive types such as boolean, number, string, symbol, bigint, and undefined.
     *
     * @param {*} value - The value to be checked.
     * 
     * @returns {boolean} - Returns `true` if the value is an object, `false` if it's a primitive type.
     */
    static assertObject(value) {
        // Exclude `null` since `typeof null` returns 'object', but it's a primitive.
        if (value === null) {
            return false;
        }

        // Check if the type of the value is 'object' or 'function'.
        // In JavaScript, functions are considered objects.
        return (typeof value === 'object' || typeof value === 'function');
    }

    /**
     * Converts a JSON string into a JavaScript object.
     *
     * This static method attempts to parse the provided string as JSON.
     * If the parsing fails (e.g., due to invalid JSON format), it returns null.
     *
     * @param {string} value - The JSON string to convert.
     * 
     * @returns {Object|null} The parsed JavaScript object if the string is valid JSON; otherwise, null.
     */
    static convertFromJson(value) {
        try {
            // Attempt to parse the JSON string.
            return JSON.parse(value);
        } catch {
            // If parsing fails, return null.
            return null;
        }
    }

    /**
     * Converts a kebab-case string to PascalCase.
     * 
     * @param {string} str - The kebab-case string to convert.
     *
     *  @returns {string} The converted PascalCase string.
     */
    static convertKebabToPascalCase(str) {
        if (!str.includes('-')) {
            return str;
        }

        return str
            .split('-')
            .filter(part => part.length > 0)
            .map(part => part[0].toUpperCase() + part.slice(1).toLowerCase())
            .join('');
    }

    /**
     * Converts a PascalCase string to a space-separated string.
     *
     * @param {string} str - The PascalCase string to convert.
     * 
     * @returns {string} - The converted space-separated string.
     */
    static convertPascalToSpaceCase(str) {
        if (!str) {
            return "";
        }

        return String(str)
            // Split acronym-to-word boundaries: JSONFile -> JSON File
            .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")

            // Split lower/digit-to-upper boundaries: sendHTTP -> send HTTP
            .replace(/([a-z0-9])([A-Z])/g, "$1 $2")

            .trim();
    }

    /**
     * Parses a given string and converts it to its corresponding boolean value.
     *
     * The function recognizes the following case-insensitive string representations:
     * - `'true'`, `'1'`, `'yes'`, `'y'`, `'on'` → `true`
     * - `'false'`, `'0'`, `'no'`, `'n'`, `'off'` → `false`
     *
     * If the input string does not match any recognized boolean representations,
     * the function returns `null` to indicate an unparseable value.
     *
     * @param {string} str - The string to parse into a boolean.
     * 
     * @returns {boolean|null} - The parsed boolean value or `null` if parsing fails.
     */
    static convertStringToBool(str) {
        if (typeof str !== 'string') {
            console.warn(`parseStringToBool: Expected a string but received type '${typeof str}'.`);
            return null;
        }

        // Trim whitespace and convert the string to lowercase for case-insensitive comparison
        const normalizedStr = str.trim().toLowerCase();

        // Define mappings of string representations to boolean values
        const trueValues = ['true', '1', 'yes', 'y', 'on'];
        const falseValues = ['false', '0', 'no', 'n', 'off'];

        if (trueValues.includes(normalizedStr)) {
            return true;
        } else if (falseValues.includes(normalizedStr)) {
            return false;
        } else {
            console.warn(`parseStringToBool: Unable to parse '${str}' to a boolean.`);
            return null;
        }
    }

    /**
     * Converts a snake_case string to PascalCase.
     * 
     * @param {string} str - The snake_case string to convert.
     *
     *  @returns {string} The converted PascalCase string.
     */
    static convertSnakeToPascalCase(str) {
        if (!str.includes('_')) {
            return str;
        }

        return str
            .split('_')
            .filter(part => part.length > 0)
            .map(part => part[0].toUpperCase() + part.slice(1).toLowerCase())
            .join('');
    }

    /**
     * Converts a Base64-encoded UTF-8 value back to its original string.
     *
     * The browser Base64 decoder returns a binary string, so this method maps
     * each binary character back to its byte value before applying UTF-8 decoding.
     * Invalid Base64 or invalid UTF-8 is allowed to throw so the field controller
     * can preserve the user's value and report conversion feedback.
     *
     * @param {string} value - The Base64-encoded UTF-8 value to decode.
     *
     * @returns {string} The decoded UTF-8 string.
     */
    static convertFromBase64(value) {
        // Decode the Base64 payload into its byte-oriented browser representation.
        const binaryValue = atob(value);

        // Restore the original byte sequence so Unicode text can be decoded without data loss.
        const utf8Bytes = Uint8Array.from(
            binaryValue,
            character => character.charCodeAt(0)
        );
        const decoder = new TextDecoder('utf-8', { fatal: true });

        return decoder.decode(utf8Bytes);
    }

    /**
     * Converts a given string to its Base64-encoded representation.
     *
     * This method takes a UTF-8 string, encodes it into bytes, and then
     * converts those bytes into a Base64-encoded string. It's useful for
     * encoding data that needs to be safely transmitted or stored in environments
     * that are not binary-safe.
     *
     * @param {string} str - The input string to be encoded into Base64.
     * 
     * @returns {string} The Base64-encoded representation of the input string.
     */
    static convertToBase64(str) {
        // Create a new TextEncoder instance to encode the string into UTF-8 bytes.
        const encoder = new TextEncoder();

        // Encode the input string into a Uint8Array of UTF-8 bytes.
        const utf8Bytes = encoder.encode(str);

        // Initialize an empty string to accumulate the binary representation.
        let binary = '';

        // Iterate over each byte in the Uint8Array.
        // Convert each byte to its corresponding ASCII character and append to the binary string.
        utf8Bytes.forEach(byte => binary += String.fromCharCode(byte));

        // Use the built-in btoa function to encode the binary string to Base64.
        return btoa(binary);
    }

    /**
     * Converts a given string to camelCase.
     *
     * The function processes the input string by:
     * 1. Removing any non-alphanumeric separators (e.g., spaces, dashes, underscores).
     * 2. Capitalizing the first letter of each word except the first one.
     * 3. Ensuring the first character of the resulting string is in lowercase.
     *
     * @param {string} str - The input string to be converted to camelCase.
     * 
     * @returns {string} - The camelCase version of the input string. Returns 'N/A' if the input is falsy.
     */
    static convertToCamelCase(str) {
        // If the input string is falsy (e.g., null, undefined, empty), return 'N/A'.
        if (!str) {
            return 'N/A';
        }

        // Replace any non-alphanumeric characters followed by a character with the uppercase of that character.
        // This removes separators and capitalizes the following letter.
        const camelCased = str.replace(/[^a-zA-Z0-9]+(.)/g, (_, chr) => chr.toUpperCase());

        // Convert the first character to lowercase to adhere to camelCase conventions.
        return camelCased.charAt(0).toLowerCase() + camelCased.slice(1);
    }

    /**
     * Convert a file:// URI into a local file system path.
     *
     * @param {string} uri - The URI to convert. Can be any string; non-file URIs will be returned unchanged.
     * @returns {string} The decoded file system path on the local machine, or the original URI if conversion fails
     *                   or the URI is not a file:// URI.
     */
    static convertToFileSystemPath(uri) {
        try {
            // Parse the input as a URL. This will throw if `uri` is not a valid URL.
            const url = new URL(uri);

            // If the scheme is not "file:", there's nothing to convert—return as-is.
            if (url.protocol !== 'file:') {
                return uri;
            }

            // Decode percent-encoded characters (e.g., "%20" → " ") in the path component.
            let filePath = decodeURIComponent(url.pathname);

            // Normalize Windows drive-letter paths:
            // URL.pathname for "file:///C:/path/to/file" is "/C:/path/to/file"
            // We detect a leading slash followed by a drive letter and colon.
            if (/^\/[A-Za-z]:/.test(filePath)) {
                // Remove the leading slash, turning "/C:/..." into "C:/..."
                filePath = filePath.slice(1);

                // Convert forward slashes to backslashes for Windows compatibility:
                // "C:/path/to/file" → "C:\path\to\file"
                filePath = filePath.replace(/\//g, '\\');
            }

            // Return the normalized path.
            return filePath;

        } catch (error) {
            // If parsing or decoding fails for any reason, fall back to returning the original input.
            return uri;
        }
    }

    /**
     * Converts a given input to an integer.
     *
     * This function takes any input, converts it to a string, and attempts to parse it into an integer.
     * If the parsed value is not a valid number (NaN) or an error occurs during conversion,
     * the function returns 0.
     *
     * @param {any} value - The input value to convert. It will be coerced to a string.
     * 
     * @returns {number} - The resulting integer, or 0 if the conversion fails.
     */
    static convertToInt(value) {
        try {
            // Convert the input to a string using template literals and parse it as an integer with base 10.
            const num = parseInt(`${value}`, 10);

            // Check if the result is NaN. If so, return 0; otherwise, return the parsed integer.
            return isNaN(num) ? 0 : num;
        } catch (error) {
            // Although parseInt typically doesn't throw errors, this catch block is a safeguard.
            // Return 0 if any unexpected error occurs during conversion.
            return 0;
        }
    }

    /**
     * Converts a JavaScript value into a formatted JSON string.
     *
     * This static method attempts to convert the provided value into a JSON string
     * with an indentation of 4 spaces for readability.
     * If the conversion fails (e.g., if the value contains circular references), it returns null.
     *
     * @param {*} value - The JavaScript value to convert to JSON. This can be any type that is JSON serializable.
     * 
     * @returns {string|null} The formatted JSON string if conversion is successful; otherwise, null.
     */
    static convertToJson(value) {
        try {
            // Attempt to stringify the value to a JSON string with 4-space indentation.
            return JSON.stringify(value, null, 4);
        } catch {
            // If stringification fails (for example, due to circular references), return null.
            return null;
        }
    }

    /**
     * Converts a camelCase string to PascalCase.
     * 
     * @param {string} str - The camelCase string.
     * 
     * @returns {string} The PascalCase version of the string.
     */
    static convertToPascalCase(str) {
        if (!str) {
            return "";
        }

        return String(str)
            // Split camel/Pascal boundaries: sendHTTP -> send HTTP
            .replace(/([a-z0-9])([A-Z])/g, "$1 $2")

            // Split acronym-to-word boundaries: readJSONFile -> read JSON File
            .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")

            // Normalize separators
            .split(/[\s_-]+/)

            // Convert each part to Pascal word
            .filter(Boolean)
            .map(part => {
                const lower = part.toLowerCase();

                return lower.charAt(0).toUpperCase() + lower.slice(1);
            })
            .join("");
    }

    /**
     * Converts all keys in a dictionary to uppercase.
     *
     * This helper function takes an input dictionary and returns a new dictionary with all keys transformed to uppercase.
     *
     * @param {Object} dict - The original dictionary with keys to be transformed.
     * 
     * @returns {Object} A new dictionary with all keys in uppercase.
     */
    static convertToUpperCase(dict) {
        return Object.entries(dict).reduce((accumulator, [key, value]) => {
            accumulator[key.toUpperCase()] = value;
            return accumulator;
        }, {});
    }

    /**
     * Recursively searches the workflow tree to find the container step
     * that directly holds a given target step.
     *
     * @param {Object}      target        The step object for which to locate the parent container.
     * @param {Object[]}    sequenceArray An array of step objects representing the current level of the workflow tree.
     * @param {Object|null} [parent=null] The step object that serves as the parent of the current sequenceArray. Pass `null` when starting from the root.
     * 
     * @returns {Object|null} The step object whose `.sequence` contains the target, or `null` if the target was not found in this branch.
     */
    static findParentContainer(target, sequenceArray, parent = null) {
        // Iterate each step in the current sequence
        for (const step of sequenceArray) {
            // If we've found the target step, return its parent container
            if (step === target) {
                return parent;
            }

            // If this step has its own child sequence, recurse into it
            if (Array.isArray(step.sequence)) {
                // pass current step as the new parent
                const found = Utilities.findParentContainer(
                    target,
                    step.sequence,
                    step);

                // If recursion found the target, bubble it up immediately
                if (found) {
                    return found;
                }
            }

            const branches = step.branches || {};
            for (const branch in branches) {
                // If this step has its own child sequence, recurse into it
                if (Array.isArray(step.branches[branch])) {
                    // pass current step as the new parent
                    const found = Utilities.findParentContainer(
                        target,
                        step.branches[branch],
                        step);

                    // If recursion found the target, bubble it up immediately
                    if (found) {
                        return found;
                    }
                }
            }
        }

        // If we exhaust the array without finding the target, return null
        return null;
    }

    /**
     * Returns the vendor options blocks of a capabilities object, as independent copies.
     *
     * The capabilities contract follows the W3C style: generic keys (such as `displayName`) are read and
     * written by name, and everything that belongs to one vendor or platform sits in its own
     * `<vendor>:options` block. The blocks are opaque here, so a step and its saved entry carry any block
     * both ways without this code knowing its fields; `sqd:options` is the designer's own block.
     *
     * @remarks
     * Compute-only.
     *
     * @param {Object} capabilities - The capabilities of a step, or of a rule, job, stage or Parallel entry;
     *                                may be missing.
     * @returns {Object|undefined} The `<vendor>:options` blocks; undefined when there are none, so the
     *                             caller writes no empty object into the automation.
     */
    static getVendorOptions(capabilities) {
        // Every vendor block ends with this suffix, after the vendor's name.
        const vendorOptionsSuffix = ':options';

        // Keep only the vendor blocks; the generic keys have their own conversion.
        const vendorEntries = Object
            .entries(capabilities ?? {})
            .filter(([key]) => key.endsWith(vendorOptionsSuffix));

        if (vendorEntries.length === 0) {
            return undefined;
        }

        // Copy the blocks, so a later edit of the step never changes an automation that was already built.
        return structuredClone(Object.fromEntries(vendorEntries));
    }

    /**
     * Writes into a step's capabilities whether its plugin is a template, as the plugin's manifest says.
     *
     * The mark is `source: "template"` in the designer's own block, `sqd:options`, so the step carries it
     * into the saved automation and back like every other vendor option. The designer reads the mark, never
     * the manifest, to offer opening the template.
     *
     * @remarks
     * Mutates the capabilities. The manifest decides: a template gets the mark, and any other plugin loses
     * a mark it was saved with. Without a manifest (a plugin the Hub does not have) nothing changes, so the
     * saved mark stays. A block left empty is removed, so an unmarked step is saved exactly as before.
     *
     * @param {Object} capabilities - The step's capabilities.
     * @param {Object} manifest - The manifest of the step's plugin; may be missing.
     */
    static setTemplateSource(capabilities, manifest) {
        // The designer's own vendor block, and the value that marks a template in it.
        const designerOptionsKey = 'sqd:options';
        const templateSource = 'template';

        // Without a manifest there is nothing to decide by.
        if (!manifest) {
            return;
        }

        // The Hub writes the source in its own letter case ("Template").
        const manifestSource = typeof manifest.source === 'string' ? manifest.source.toLowerCase() : '';
        const isTemplate = manifestSource === templateSource;
        const { source: savedSource, ...otherOptions } = capabilities[designerOptionsKey] ?? {};

        // Keep a source this code does not know; only the template mark is decided here.
        const isOtherSource = savedSource !== undefined && savedSource !== templateSource;
        const sourceOptions = isOtherSource ? { source: savedSource } : {};
        const options = isTemplate ? { ...otherOptions, source: templateSource } : { ...otherOptions, ...sourceOptions };

        // Write the block back only when it holds something.
        delete capabilities[designerOptionsKey];

        if (Object.keys(options).length > 0) {
            capabilities[designerOptionsKey] = options;
        }
    }

    /**
     * Tests whether a step, or an entry of a built automation, is marked as a template.
     *
     * @remarks
     * Compute-only. See setTemplateSource for the mark.
     *
     * @param {Object} entry - The step or the entry; may be missing.
     * @returns {boolean} True when it carries `source: "template"` in its `sqd:options` block.
     */
    static testTemplateSource(entry) {
        return entry?.capabilities?.['sqd:options']?.source === 'template';
    }

    /**
     * Invokes an event of a specified type on all elements matching a selector.
     *
     * @param {Object}  options            - Options for the event invocation.
     * @param {string}  options.selector   - CSS selector to target elements.
     * @param {string}  options.type       - The type of event to create and dispatch (e.g., "click", "input").
     * @param {boolean} options.bubbles    - Whether the event bubbles up through the DOM.
     * @param {boolean} options.cancelable - Whether the event's default action can be prevented.
     */
    static invokeEvent(options) {
        // Query all elements in the document that match the provided selector.
        const elements = document.querySelectorAll(options.selector) || [];

        // Create a new event with the specified type and properties.
        const event = new Event(options.type, {
            bubbles: options.bubbles,
            cancelable: options.cancelable
        });

        // Loop through each element and dispatch the event.
        for (const element of elements) {
            element.dispatchEvent(event);
        }
    }

    /**
     * Generates a unique identifier (UID) as a hexadecimal string.
     *
     * @returns {string} A unique identifier generated by combining a random number and converting it to a hexadecimal string.
     */
    static newUid() {
        return Math.ceil(Math.random() * 10 ** 16).toString(16);
    }

    /**
     * Fetches all available SVG icons from the backend and returns them
     * as a dictionary: { [iconName]: svgContent }.
     */
    static async readSvgIcons() {
        // Fetch SVG icons from the backend API
        const svg = await fetch("/api/v4/g4/integration/svgs").then(response => response.text());

        // Return dictionary of icons
        return JSON.parse(svg);
    }

    /**
     * Adjusts the height of a textarea element based on its content while enforcing a maximum number of lines.
     * 
     * The function resets the textarea height to 'auto' to calculate the full content height, then adjusts
     * the height while ensuring that it does not exceed the height corresponding to the maximum allowed lines.
     * If the content fits within the maximum height, it hides the vertical scrollbar; otherwise, it enables scrolling.
     *
     * @param {HTMLTextAreaElement} textarea - The textarea element to be resized.
     * @param {number} maxLines              - The maximum number of lines the textarea can expand to.
     */
    static setTextareaSize(textarea, maxLines) {
        // Reset the height to 'auto' so the scrollHeight reflects the content's full height.
        textarea.style.height = 'auto';

        // Determine the full height of the content within the textarea.
        const contentHeight = textarea.scrollHeight;

        // Retrieve computed styles to calculate line height and minimum height.
        const computedStyle = window.getComputedStyle(textarea);
        const lineHeight = parseFloat(computedStyle.lineHeight);
        const minHeight = parseFloat(computedStyle.minHeight);

        // Calculate the maximum allowed height based on the specified maximum number of lines.
        const maxHeight = lineHeight * maxLines;

        if (contentHeight <= maxHeight) {
            // If content fits within the maximum allowed height, adjust the textarea height accordingly.
            // Ensure that the height is not set below the minimum height.
            textarea.style.height = contentHeight > minHeight ? `${contentHeight}px` : `${minHeight}px`;

            // Hide the vertical scrollbar as the content does not require scrolling.
            textarea.style.overflowY = 'hidden';
        } else {
            // If content exceeds the maximum allowed height, restrict the textarea height.
            textarea.style.height = `${maxHeight}px`;

            // Enable the vertical scrollbar to allow the user to scroll through the overflowing content.
            textarea.style.overflowY = contentHeight === 0 ? 'hidden' : 'scroll';
        }
    }

    /**
     * Replaces an <img> or <image> element inside the given parent toolbox element
     * with an inline <svg> element. This enables styling SVG paths directly (e.g., fill).
     *
     * 1. Locate <img> or <image>.
     * 2. Read the `src` (for <img>) or `href` (for <image>).
     * 3. Fetch the SVG file contents.
     * 4. Parse the SVG markup into a DOM <svg>.
     * 5. Replace the original <img> or apply dimension attributes if it was an <image>.
     *
     * @param {HTMLElement} parentElement - The element containing the icon (<img> or <image>).
     * @param {Object}      [svgsCache]   - Optional cache of SVG contents to avoid repeated fetches.
     * @returns {Promise<SVGElement | null>} The injected inline SVG element (if successful).
     */
    static async switchImage(parentElement, svgsCache) {
        /**
         * Resolves the SVG content for a given source (URL or local file).
         * First, it checks if the SVG is available in the cache. If not, it fetches the SVG from the source.
         */
        const resolveSvg = async (src, svgCache) => {
             // Extract the file name from the URL path by splitting on '/' and removing the file extension
            const fileName = src
                .split('/')                 // Split the path into parts based on '/'
                .pop()                      // Get the last part, which is the file name with extension
                .replace(/\.[^/.]+$/, "")   // Remove the extension (e.g., ".svg")
                .replace(/^icon-/i, "");    // Remove "icon-" prefix if present

            // Check if the SVG is already in the cache; if it is, return it
            // Return the cached SVG content
            if (svgCache && fileName in svgCache) {
                return svgCache[fileName];
            }

            // Fetch the SVG resource
            const response = await fetch(src);

            // If the SVG was not found in the cache, fetch it from the source URL
            // If the response is not successful, throw an error with a message
            if (!response.ok) {
                throw new Error(`Failed to fetch SVG from ${src}: ${response.statusText}`);
            }

            // Return the fetched SVG content as a string
            return await response.text();
        };

        // Attempt to locate either <img> or <image> inside this element.
        // "img,image" allows handling both HTML <img> and SVG <image>.
        const image = parentElement.querySelector("img,image");
        if (!image) {
            // Nothing to replace — exit early.
            return;
        }

        // Determine where the SVG file path is stored.
        // <img> uses "src", <image> uses "href".
        const src = image.getAttribute("src") || image.getAttribute("href");
        if (!src) {
            // Missing file reference — cannot fetch SVG.
            return;
        }

        try {
            // Fetch SVG markup from local file or URL.
            const svgText = await resolveSvg(src, svgsCache);

            // Convert raw SVG XML text into a DOM <svg> element.
            const parser = new DOMParser();
            const svgDoc = parser.parseFromString(svgText, "image/svg+xml");
            const svgElement = svgDoc.documentElement;

            // The original element is <img>
            if (image.tagName !== "image") {
                // Replace the original <img> with the new inline <svg>.
                image.replaceWith(svgElement);

                // Return the new inline SVG element.
                return svgElement;
            }

            // The original element is <image> (inside <svg>)
            // <image> elements have placement attributes (x, y, width, height)
            // that must be copied into the new inline <svg>.
            const width = image.getAttribute("width");
            const height = image.getAttribute("height");
            const x = image.getAttribute("x");
            const y = image.getAttribute("y");

            // Reapply all spatial attributes to the new SVG for proper alignment.
            if (width) svgElement.setAttribute("width", width);
            if (height) svgElement.setAttribute("height", height);
            if (x) svgElement.setAttribute("x", x);
            if (y) svgElement.setAttribute("y", y);

            // Ensures SVG maintains proportions inside its box.
            svgElement.setAttribute("preserveAspectRatio", "xMidYMid meet");

            // Replace the original <img> with the new inline <svg>.
            image.replaceWith(svgElement);

            // Replace the original <image> with the new inline <svg>.
            return svgElement;
        }
        catch (error) {
            // If something goes wrong (fetch/parse), fail gracefully and move on.
            console.error("Failed to inline SVG:", error);
        }
    }

    /**
     * Replaces <img> icons under a given selector with inline SVG elements
     * and applies a CSS class to their primary <path>.  
     *
     * @param {string} selector    - CSS selector for the elements containing <img> icons.
     * @param {string} imageClass  - CSS class to apply on the <path> element of the injected SVG.
     * @param {Object} svgsCache   - Optional cache of SVG contents to avoid repeated fetches.
     *
     * This utility:
     * 1. Finds all matching DOM elements.
     * 2. Converts their <img> source into an inline SVG via Utilities.switchImage().
     * 3. Ensures the SVG is valid before applying the provided CSS class.
     */
    static async switchImages(selector, imageClass, svgsCache) {
        // Select all elements that should have their <img> replaced by inline SVG.
        const elements = document.querySelectorAll(selector);

        // Iterate over each matched element.
        for (const element of elements) {
            // Convert the nested <img> into an inline SVG.
            // Returns null/undefined if the operation failed.
            const svg = await Utilities.switchImage(element, svgsCache);

            // If the SVG failed to load or parse — skip this element.
            if (!svg) {
                continue;
            }

            // Locate the main <path> node inside the injected SVG
            // (toolbox icons usually contain a single main path).
            const path = svg.querySelector("path");

            // If found, attach the provided CSS class so styling can be applied globally.
            if (path) {
                path.classList.add(imageClass);
            }
        }
    }

    /**
     * Toggles the designer theme between the g4 theme and the dark theme.
     *
     * Only the file name of the <link id="theme-stylesheet"> is swapped; its folder (or full URL) is kept,
     * so the toggle works wherever the page is served from.
     */
    static switchMode() {
        // Retrieve the <link> element that holds the current theme stylesheet using its ID
        const themeStylesheet = document.getElementById('theme-stylesheet');

        // Read the current stylesheet reference
        const href = themeStylesheet.getAttribute('href');

        // Decide by file name: dark goes back to g4, anything else goes to dark
        const isDark = href.toLowerCase().endsWith('designer-blueprint-parameters-dark.css');
        const themeFile = isDark
            ? 'designer-blueprint-parameters-g4.css'
            : 'designer-blueprint-parameters-dark.css';

        // Replace only the file name (everything after the last '/'); linear, one character class
        themeStylesheet.setAttribute('href', href.replace(/[^/]*$/, themeFile));
    }

    /**
    * Waits for a DOM element matching the specified selector to appear within a given timeout.
    *
    * This function repeatedly checks for the presence of a DOM element that matches the provided
    * CSS selector at regular intervals. If the element is found within the specified timeout period,
    * the promise resolves with the found element. If the timeout is reached without finding the element,
    * the promise rejects with an error.
    *
    * @param {string} selector - The CSS selector of the element to wait for.
    * @param {number} [timeout=5000] - The maximum time to wait for the element in milliseconds. Default is 5000ms.
    * 
    * @returns {Promise<HTMLElement>} A promise that resolves with the found HTMLElement or rejects with an error if the timeout is reached.
    */
    static waitForElement(selector, timeout = 5000) {
        return new Promise((resolve, reject) => {
            // Interval time in milliseconds between each check
            const interval = 100;

            // Tracks the total elapsed time
            let elapsedTime = 0;

            /**
             * Repeatedly checks for the presence of the element.
             *
             * - If the element is found, clears the interval and resolves the promise with the element.
             * - If the timeout is reached without finding the element, clears the interval and rejects the promise with an error.
             */
            const intervalId = setInterval(() => {
                // Attempt to find the element
                const element = document.querySelector(selector);

                if (element) {
                    clearInterval(intervalId); // Stop further checks
                    resolve(element);          // Resolve the promise with the found element
                } else {
                    // Increment the elapsed time
                    elapsedTime += interval;

                    // Stop further checks
                    // Reject the promise with an error
                    if (elapsedTime >= timeout) {
                        clearInterval(intervalId);
                        reject(new Error(`Timeout waiting for element: ${selector}`));
                    }
                }
            }, interval);
        });
    }
}
