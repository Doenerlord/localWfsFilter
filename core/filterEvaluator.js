import {AST_NODE_TYPES, COMPARISON_OPERATORS, LOGICAL_OPERATORS} from "./astTypes.js";

/**
 * Checks whether a value can be interpreted as a finite number.
 * @param {*} value The value to test.
 * @returns {boolean} True if numeric.
 */
function isNumeric (value) {
    if (typeof value === "number") {
        return Number.isFinite(value);
    }
    if (typeof value === "string") {
        const trimmed = value.trim();

        return trimmed !== "" && Number.isFinite(Number(trimmed));
    }
    return false;
}

/**
 * Compares two values for equality with optional case-insensitivity
 * and tolerant number/numeric-string matching.
 * @param {*} propVal Feature property value.
 * @param {*} filterVal Filter literal value.
 * @param {boolean} matchCase Whether string comparison is case-sensitive.
 * @returns {boolean} True if equal.
 */
function areValuesEqual (propVal, filterVal, matchCase) {
    if (isNumeric(propVal) && isNumeric(filterVal)) {
        return Number(propVal) === Number(filterVal);
    }

    if (typeof propVal === "boolean" && typeof filterVal === "boolean") {
        return propVal === filterVal;
    }

    if (typeof propVal === "boolean" && typeof filterVal === "string") {
        const normalized = filterVal.trim().toLowerCase();

        if (normalized === "true" || normalized === "false") {
            return String(propVal) === normalized;
        }
    }

    const strA = String(propVal),
        strB = String(filterVal);

    if (!matchCase) {
        return strA.toLowerCase() === strB.toLowerCase();
    }

    return strA === strB;
}

/**
 * Compares two values numerically if both are numeric, otherwise lexicographically.
 * @param {*} a First value.
 * @param {*} b Second value.
 * @returns {number} Negative if a < b, positive if a > b, 0 if equal.
 */
function compareValues (a, b) {
    if (isNumeric(a) && isNumeric(b)) {
        return Number(a) - Number(b);
    }

    const strA = String(a),
        strB = String(b);

    if (strA < strB) {
        return -1;
    }
    if (strA > strB) {
        return 1;
    }
    return 0;
}

/**
 * Tokenizes a LIKE pattern into literal chars, single-char wildcards, and multi-char wildcards
 * without using RegExp (preventing ReDoS).
 * @param {string} pattern The LIKE pattern string.
 * @param {string} wildCard Multi-character wildcard (e.g. "*").
 * @param {string} singleChar Single-character wildcard (e.g. "?").
 * @param {string} escapeChar Escape character (e.g. "\\").
 * @param {boolean} matchCase Whether matching is case-sensitive.
 * @returns {Array<{type: string, value?: string}>} Parsed pattern tokens.
 */
function tokenizeLikePattern (pattern, wildCard, singleChar, escapeChar, matchCase) {
    const tokens = [];

    for (let i = 0; i < pattern.length; i++) {
        const ch = pattern[i];

        if (escapeChar && ch === escapeChar && i + 1 < pattern.length) {
            i++;
            const escaped = matchCase ? pattern[i] : pattern[i].toLowerCase();

            tokens.push({type: "char", value: escaped});
        }
        else if (wildCard && ch === wildCard) {
            // Collapse consecutive multi-char wildcards
            if (tokens.length === 0 || tokens[tokens.length - 1].type !== "wild") {
                tokens.push({type: "wild"});
            }
        }
        else if (singleChar && ch === singleChar) {
            tokens.push({type: "single"});
        }
        else {
            const literal = matchCase ? ch : ch.toLowerCase();

            tokens.push({type: "char", value: literal});
        }
    }

    return tokens;
}

/**
 * Matches a string against a LIKE pattern using an iterative two-pointer algorithm.
 * @param {string} input The input string to test.
 * @param {Object} ast The LIKE comparison AST node.
 * @returns {boolean} True if the input matches the pattern.
 */
function matchLike (input, ast) {
    const matchCase = ast.matchCase !== false,
        text = matchCase ? input : input.toLowerCase(),
        tokens = tokenizeLikePattern(
            ast.pattern,
            ast.wildCard ?? "*",
            ast.singleChar ?? "?",
            ast.escapeChar ?? "\\",
            matchCase
        );

    let si = 0,
        ti = 0,
        starTi = -1,
        starSi = 0;

    while (si < text.length) {
        if (ti < tokens.length && (tokens[ti].type === "single" || (tokens[ti].type === "char" && tokens[ti].value === text[si]))) {
            si++;
            ti++;
        }
        else if (ti < tokens.length && tokens[ti].type === "wild") {
            starTi = ti;
            starSi = si;
            ti++;
        }
        else if (starTi !== -1) {
            ti = starTi + 1;
            starSi++;
            si = starSi;
        }
        else {
            return false;
        }
    }

    while (ti < tokens.length && tokens[ti].type === "wild") {
        ti++;
    }

    return ti === tokens.length;
}

/**
 * Resolves a property value from feature properties, falling back to the
 * unprefixed local name if the filter property includes a XML namespace prefix (e.g. "ogdwien:GROBDATIERUNG").
 * @param {Object} properties Feature properties object.
 * @param {string} propertyName Property name from the filter AST.
 * @returns {*} Property value or undefined.
 */
function resolvePropertyValue (properties, propertyName) {
    if (Object.prototype.hasOwnProperty.call(properties, propertyName)) {
        return properties[propertyName];
    }

    const colonIndex = propertyName.indexOf(":");

    if (colonIndex !== -1) {
        const localName = propertyName.slice(colonIndex + 1);

        if (Object.prototype.hasOwnProperty.call(properties, localName)) {
            return properties[localName];
        }
    }

    return undefined;
}

/**
 * Evaluates a comparison AST node against a feature properties object.
 * @param {Object} ast The comparison AST node.
 * @param {Object} properties Feature properties object.
 * @returns {boolean} Evaluation result.
 */
function evaluateComparison (ast, properties) {
    const propVal = resolvePropertyValue(properties, ast.property);

    if (ast.operator === COMPARISON_OPERATORS.IS_NULL) {
        return propVal === null || propVal === undefined || propVal === "";
    }

    if (propVal === undefined || propVal === null) {
        return false;
    }

    switch (ast.operator) {
        case COMPARISON_OPERATORS.EQ:
            return areValuesEqual(propVal, ast.value, ast.matchCase !== false);
        case COMPARISON_OPERATORS.NEQ:
            return !areValuesEqual(propVal, ast.value, ast.matchCase !== false);
        case COMPARISON_OPERATORS.LT:
            return compareValues(propVal, ast.value) < 0;
        case COMPARISON_OPERATORS.LTE:
            return compareValues(propVal, ast.value) <= 0;
        case COMPARISON_OPERATORS.GT:
            return compareValues(propVal, ast.value) > 0;
        case COMPARISON_OPERATORS.GTE:
            return compareValues(propVal, ast.value) >= 0;
        case COMPARISON_OPERATORS.BETWEEN:
            return compareValues(propVal, ast.lower) >= 0 && compareValues(propVal, ast.upper) <= 0;
        case COMPARISON_OPERATORS.LIKE:
            return matchLike(String(propVal), ast);
        case COMPARISON_OPERATORS.IN:
            return ast.values.some(val => areValuesEqual(propVal, val, ast.matchCase !== false));
        default:
            throw new Error(`Unsupported comparison operator in AST: "${ast.operator}"`);
    }
}

/**
 * Evaluates a filter AST against a feature properties object.
 * @param {Object} ast The internal filter AST node.
 * @param {Object} properties Feature attributes/properties object.
 * @returns {boolean} True if the feature matches the filter.
 */
export function evaluateFilter (ast, properties) {
    if (!ast || typeof ast !== "object") {
        throw new Error("Filter AST must be an object");
    }

    const props = properties && typeof properties === "object" ? properties : {};

    if (ast.type === AST_NODE_TYPES.LOGICAL) {
        if (ast.operator === LOGICAL_OPERATORS.AND) {
            return ast.children.every(child => evaluateFilter(child, props));
        }
        if (ast.operator === LOGICAL_OPERATORS.OR) {
            return ast.children.some(child => evaluateFilter(child, props));
        }
        if (ast.operator === LOGICAL_OPERATORS.NOT) {
            return !evaluateFilter(ast.child, props);
        }
        throw new Error(`Unsupported logical operator in AST: "${ast.operator}"`);
    }

    if (ast.type === AST_NODE_TYPES.COMPARISON) {
        return evaluateComparison(ast, props);
    }

    throw new Error(`Unsupported AST node type: "${ast.type}"`);
}

export default {
    evaluateFilter
};
