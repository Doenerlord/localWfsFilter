import {AST_NODE_TYPES, COMPARISON_OPERATORS, LOGICAL_OPERATORS} from "./astTypes.js";

const VALID_COMPARISON_OPERATORS = new Set(Object.values(COMPARISON_OPERATORS));

/**
 * Validates that a value is a non-null plain object.
 * @param {*} value Value to check.
 * @returns {boolean} True if plain object.
 */
function isPlainObject (value) {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Validates and normalizes a declarative JSON filter rule into the internal AST.
 * @param {Object} rule Declarative JSON filter rule object.
 * @returns {Object} The normalized internal AST node.
 * @throws {Error} When the JSON rule structure or operator is invalid.
 */
export function parseJsonFilter (rule) {
    if (!isPlainObject(rule)) {
        throw new Error("JSON filter rule must be a non-null object");
    }

    const rawOperator = rule.operator;

    if (typeof rawOperator !== "string" || rawOperator.trim() === "") {
        throw new Error("JSON filter rule must specify a non-empty \"operator\"");
    }

    const upperOp = rawOperator.toUpperCase();

    if (upperOp === LOGICAL_OPERATORS.AND || upperOp === LOGICAL_OPERATORS.OR) {
        if (!Array.isArray(rule.conditions) || rule.conditions.length === 0) {
            throw new Error(`Logical operator "${upperOp}" requires a non-empty "conditions" array`);
        }

        return {
            type: AST_NODE_TYPES.LOGICAL,
            operator: upperOp,
            children: rule.conditions.map(parseJsonFilter)
        };
    }

    if (upperOp === LOGICAL_OPERATORS.NOT) {
        let childRule = rule.condition;

        if (!childRule && Array.isArray(rule.conditions) && rule.conditions.length === 1) {
            childRule = rule.conditions[0];
        }

        if (!isPlainObject(childRule)) {
            throw new Error("Logical operator \"NOT\" requires a \"condition\" object (or single-element \"conditions\" array)");
        }

        return {
            type: AST_NODE_TYPES.LOGICAL,
            operator: LOGICAL_OPERATORS.NOT,
            child: parseJsonFilter(childRule)
        };
    }

    if (!VALID_COMPARISON_OPERATORS.has(rawOperator)) {
        throw new Error(`Unsupported JSON filter operator: "${rawOperator}"`);
    }

    if (typeof rule.property !== "string" || rule.property.trim() === "") {
        throw new Error(`Comparison operator "${rawOperator}" requires a non-empty "property" string`);
    }

    const property = rule.property.trim();

    if (rawOperator === COMPARISON_OPERATORS.IS_NULL) {
        return {
            type: AST_NODE_TYPES.COMPARISON,
            operator: COMPARISON_OPERATORS.IS_NULL,
            property
        };
    }

    if (rawOperator === COMPARISON_OPERATORS.BETWEEN) {
        let lower = rule.lower,
            upper = rule.upper;

        if ((lower === undefined || upper === undefined) && Array.isArray(rule.value) && rule.value.length === 2) {
            lower = rule.value[0];
            upper = rule.value[1];
        }

        if (lower === undefined || lower === null || upper === undefined || upper === null) {
            throw new Error("Comparison operator \"between\" requires \"lower\" and \"upper\" bounds");
        }

        return {
            type: AST_NODE_TYPES.COMPARISON,
            operator: COMPARISON_OPERATORS.BETWEEN,
            property,
            lower,
            upper
        };
    }

    if (rawOperator === COMPARISON_OPERATORS.IN) {
        if (!Array.isArray(rule.values)) {
            throw new Error("Comparison operator \"in\" requires a \"values\" array");
        }

        return {
            type: AST_NODE_TYPES.COMPARISON,
            operator: COMPARISON_OPERATORS.IN,
            property,
            values: rule.values,
            matchCase: rule.matchCase !== false
        };
    }

    if (rawOperator === COMPARISON_OPERATORS.LIKE) {
        if (rule.value === undefined || rule.value === null) {
            throw new Error("Comparison operator \"like\" requires a \"value\" pattern");
        }

        return {
            type: AST_NODE_TYPES.COMPARISON,
            operator: COMPARISON_OPERATORS.LIKE,
            property,
            pattern: String(rule.value),
            wildCard: typeof rule.wildCard === "string" ? rule.wildCard : "*",
            singleChar: typeof rule.singleChar === "string" ? rule.singleChar : "?",
            escapeChar: typeof rule.escapeChar === "string" ? rule.escapeChar : "\\",
            matchCase: rule.matchCase !== false
        };
    }

    if (rule.value === undefined) {
        throw new Error(`Comparison operator "${rawOperator}" requires a "value"`);
    }

    const node = {
        type: AST_NODE_TYPES.COMPARISON,
        operator: rawOperator,
        property,
        value: rule.value
    };

    if (rawOperator === COMPARISON_OPERATORS.EQ || rawOperator === COMPARISON_OPERATORS.NEQ) {
        node.matchCase = rule.matchCase !== false;
    }

    return node;
}

export default {
    parseJsonFilter
};
