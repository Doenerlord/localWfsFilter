import {AST_NODE_TYPES, COMPARISON_OPERATORS, LOGICAL_OPERATORS} from "./astTypes.js";

const SIMPLE_COMPARISON_MAP = {
    PropertyIsEqualTo: COMPARISON_OPERATORS.EQ,
    PropertyIsNotEqualTo: COMPARISON_OPERATORS.NEQ,
    PropertyIsLessThan: COMPARISON_OPERATORS.LT,
    PropertyIsLessThanOrEqualTo: COMPARISON_OPERATORS.LTE,
    PropertyIsGreaterThan: COMPARISON_OPERATORS.GT,
    PropertyIsGreaterThanOrEqualTo: COMPARISON_OPERATORS.GTE
};

/**
 * Returns direct element children of a DOM element.
 * @param {Element} element The parent DOM element.
 * @returns {Element[]} List of child elements.
 */
function getElementChildren (element) {
    const children = [];

    for (let i = 0; i < element.childNodes.length; i++) {
        if (element.childNodes[i].nodeType === 1) {
            children.push(element.childNodes[i]);
        }
    }

    return children;
}

/**
 * Finds the first direct child element matching one of the given local names.
 * @param {Element} parent The parent DOM element.
 * @param {string[]} localNames Allowed local names.
 * @returns {Element|undefined} Matching child element or undefined.
 */
function findChildByLocalName (parent, localNames) {
    const children = getElementChildren(parent);

    return children.find(child => localNames.includes(child.localName));
}

/**
 * Extracts and validates the property name from PropertyName or ValueReference.
 * @param {Element} element The operator DOM element.
 * @returns {string} The property name.
 */
function extractPropertyName (element) {
    const propEl = findChildByLocalName(element, ["PropertyName", "ValueReference"]);

    if (!propEl) {
        throw new Error(`Missing PropertyName or ValueReference in <${element.localName}>`);
    }

    const name = propEl.textContent?.trim();

    if (!name) {
        throw new Error(`Empty PropertyName or ValueReference in <${element.localName}>`);
    }

    return name;
}

/**
 * Extracts the literal value from a Literal child element.
 * @param {Element} element The parent DOM element.
 * @returns {string} The literal text value.
 */
function extractLiteral (element) {
    const literalEl = findChildByLocalName(element, ["Literal"]);

    if (!literalEl) {
        throw new Error(`Missing Literal in <${element.localName}>`);
    }

    return literalEl.textContent ?? "";
}

/**
 * Parses an optional boolean matchCase attribute.
 * @param {Element} element The DOM element.
 * @returns {boolean} Parsed matchCase flag (defaults to true).
 */
function parseMatchCase (element) {
    const attr = element.getAttribute("matchCase");

    if (attr === null) {
        return true;
    }
    if (attr === "true") {
        return true;
    }
    if (attr === "false") {
        return false;
    }
    throw new Error(`Invalid matchCase attribute "${attr}" in <${element.localName}>`);
}

/**
 * Parses a boundary element (LowerBoundary or UpperBoundary) of PropertyIsBetween.
 * @param {Element} parent The PropertyIsBetween element.
 * @param {string} boundaryName "LowerBoundary" or "UpperBoundary".
 * @returns {string} The boundary literal value.
 */
function extractBoundaryValue (parent, boundaryName) {
    const boundaryEl = findChildByLocalName(parent, [boundaryName]);

    if (!boundaryEl) {
        throw new Error(`Missing <${boundaryName}> in <PropertyIsBetween>`);
    }

    const literalEl = findChildByLocalName(boundaryEl, ["Literal"]);

    if (literalEl) {
        return literalEl.textContent ?? "";
    }

    return boundaryEl.textContent?.trim() ?? "";
}

/**
 * Recursively parses a DOM filter operator element into an internal AST node.
 * @param {Element} element The DOM element to parse.
 * @returns {Object} The parsed AST node.
 */
function parseFilterElement (element) {
    const name = element.localName;

    if (name === "And" || name === "Or") {
        const children = getElementChildren(element);

        if (children.length === 0) {
            throw new Error(`<${name}> operator must contain at least one child condition`);
        }

        return {
            type: AST_NODE_TYPES.LOGICAL,
            operator: name === "And" ? LOGICAL_OPERATORS.AND : LOGICAL_OPERATORS.OR,
            children: children.map(parseFilterElement)
        };
    }

    if (name === "Not") {
        const children = getElementChildren(element);

        if (children.length !== 1) {
            throw new Error(`<Not> operator must contain exactly one child condition, found ${children.length}`);
        }

        return {
            type: AST_NODE_TYPES.LOGICAL,
            operator: LOGICAL_OPERATORS.NOT,
            child: parseFilterElement(children[0])
        };
    }

    if (Object.prototype.hasOwnProperty.call(SIMPLE_COMPARISON_MAP, name)) {
        const node = {
            type: AST_NODE_TYPES.COMPARISON,
            operator: SIMPLE_COMPARISON_MAP[name],
            property: extractPropertyName(element),
            value: extractLiteral(element)
        };

        if (name === "PropertyIsEqualTo" || name === "PropertyIsNotEqualTo") {
            node.matchCase = parseMatchCase(element);
        }

        return node;
    }

    if (name === "PropertyIsBetween") {
        return {
            type: AST_NODE_TYPES.COMPARISON,
            operator: COMPARISON_OPERATORS.BETWEEN,
            property: extractPropertyName(element),
            lower: extractBoundaryValue(element, "LowerBoundary"),
            upper: extractBoundaryValue(element, "UpperBoundary")
        };
    }

    if (name === "PropertyIsNull") {
        return {
            type: AST_NODE_TYPES.COMPARISON,
            operator: COMPARISON_OPERATORS.IS_NULL,
            property: extractPropertyName(element)
        };
    }

    if (name === "PropertyIsLike") {
        const wildCard = element.getAttribute("wildCard") ?? "*",
            singleChar = element.getAttribute("singleChar") ?? "?",
            escapeChar = element.getAttribute("escapeChar") ?? "\\";

        return {
            type: AST_NODE_TYPES.COMPARISON,
            operator: COMPARISON_OPERATORS.LIKE,
            property: extractPropertyName(element),
            pattern: extractLiteral(element),
            wildCard,
            singleChar,
            escapeChar,
            matchCase: parseMatchCase(element)
        };
    }

    throw new Error(`Unsupported XML filter operator: "${name}"`);
}

/**
 * Finds the first descendant element with localName === "Filter" (e.g. inside wfs:GetFeature/wfs:Query).
 * @param {Element} root The document root element.
 * @returns {Element|null} The Filter element or null if not found.
 */
function findFilterElement (root) {
    if (root.localName === "Filter") {
        return root;
    }

    const queue = [...getElementChildren(root)];

    while (queue.length > 0) {
        const current = queue.shift();

        if (current.localName === "Filter") {
            return current;
        }
        queue.push(...getElementChildren(current));
    }

    return null;
}

/**
 * Parses an OGC Filter Encoding 1.1.0 or 2.0 XML string into an internal filter AST.
 * @param {string} xmlString The OGC XML filter string.
 * @returns {Object} The root AST node.
 * @throws {Error} When the XML is invalid, empty, or contains unsupported operators.
 */
export function parseXmlFilter (xmlString) {
    if (typeof xmlString !== "string" || xmlString.trim() === "") {
        throw new Error("XML filter must be a non-empty string");
    }

    const parser = new DOMParser(),
        doc = parser.parseFromString(xmlString, "application/xml"),
        parserErrors = doc.getElementsByTagName("parsererror");

    if (parserErrors.length > 0 || !doc.documentElement || doc.documentElement.localName === "parsererror") {
        throw new Error("Invalid XML filter document");
    }

    const root = doc.documentElement,
        filterEl = findFilterElement(root);

    if (filterEl) {
        const children = getElementChildren(filterEl);

        if (children.length !== 1) {
            throw new Error(`<Filter> element must contain exactly one root condition, found ${children.length}`);
        }

        return parseFilterElement(children[0]);
    }

    return parseFilterElement(root);
}

export default {
    parseXmlFilter
};
