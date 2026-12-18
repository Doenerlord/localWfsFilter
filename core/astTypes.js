/**
 * AST node types used by localWfsFilter parsers and evaluator.
 * @type {Object<string, string>}
 */
export const AST_NODE_TYPES = {
    LOGICAL: "logical",
    COMPARISON: "comparison"
};

/**
 * Supported logical operators in the internal filter AST.
 * @type {Object<string, string>}
 */
export const LOGICAL_OPERATORS = {
    AND: "AND",
    OR: "OR",
    NOT: "NOT"
};

/**
 * Supported comparison operators in the internal filter AST.
 * @type {Object<string, string>}
 */
export const COMPARISON_OPERATORS = {
    EQ: "eq",
    NEQ: "neq",
    LT: "lt",
    LTE: "lte",
    GT: "gt",
    GTE: "gte",
    BETWEEN: "between",
    IS_NULL: "isNull",
    LIKE: "like",
    IN: "in"
};
