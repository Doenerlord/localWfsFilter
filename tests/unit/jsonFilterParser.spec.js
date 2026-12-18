import {expect} from "chai";
import {parseJsonFilter} from "../../core/jsonFilterParser.js";
import {AST_NODE_TYPES, COMPARISON_OPERATORS, LOGICAL_OPERATORS} from "../../core/astTypes.js";

describe("addons/localWfsFilter/core/jsonFilterParser.js", () => {
    it("parses nested logical AND / OR / NOT rules", () => {
        const rule = {
                operator: "AND",
                conditions: [
                    {property: "schulform", operator: "eq", value: "Grundschule", matchCase: false},
                    {
                        operator: "OR",
                        conditions: [
                            {property: "status", operator: "neq", value: "geschlossen"},
                            {
                                operator: "NOT",
                                condition: {property: "bemerkung", operator: "isNull"}
                            }
                        ]
                    }
                ]
            },
            ast = parseJsonFilter(rule);

        expect(ast).to.deep.equal({
            type: AST_NODE_TYPES.LOGICAL,
            operator: LOGICAL_OPERATORS.AND,
            children: [
                {
                    type: AST_NODE_TYPES.COMPARISON,
                    operator: COMPARISON_OPERATORS.EQ,
                    property: "schulform",
                    value: "Grundschule",
                    matchCase: false
                },
                {
                    type: AST_NODE_TYPES.LOGICAL,
                    operator: LOGICAL_OPERATORS.OR,
                    children: [
                        {
                            type: AST_NODE_TYPES.COMPARISON,
                            operator: COMPARISON_OPERATORS.NEQ,
                            property: "status",
                            value: "geschlossen",
                            matchCase: true
                        },
                        {
                            type: AST_NODE_TYPES.LOGICAL,
                            operator: LOGICAL_OPERATORS.NOT,
                            child: {
                                type: AST_NODE_TYPES.COMPARISON,
                                operator: COMPARISON_OPERATORS.IS_NULL,
                                property: "bemerkung"
                            }
                        }
                    ]
                }
            ]
        });
    });

    it("parses lt, lte, gt, gte, between, like, and in operators", () => {
        expect(parseJsonFilter({property: "a", operator: "lt", value: 10})).to.deep.equal({
            type: AST_NODE_TYPES.COMPARISON,
            operator: COMPARISON_OPERATORS.LT,
            property: "a",
            value: 10
        });
        expect(parseJsonFilter({property: "a", operator: "lte", value: 10}).operator).to.equal("lte");
        expect(parseJsonFilter({property: "a", operator: "gt", value: 10}).operator).to.equal("gt");
        expect(parseJsonFilter({property: "a", operator: "gte", value: 10}).operator).to.equal("gte");

        expect(parseJsonFilter({property: "b", operator: "between", lower: 1, upper: 5})).to.deep.equal({
            type: AST_NODE_TYPES.COMPARISON,
            operator: COMPARISON_OPERATORS.BETWEEN,
            property: "b",
            lower: 1,
            upper: 5
        });

        expect(parseJsonFilter({property: "c", operator: "like", value: "*Test*", matchCase: false})).to.deep.equal({
            type: AST_NODE_TYPES.COMPARISON,
            operator: COMPARISON_OPERATORS.LIKE,
            property: "c",
            pattern: "*Test*",
            wildCard: "*",
            singleChar: "?",
            escapeChar: "\\",
            matchCase: false
        });

        expect(parseJsonFilter({property: "d", operator: "in", values: ["A", "B"], matchCase: false})).to.deep.equal({
            type: AST_NODE_TYPES.COMPARISON,
            operator: COMPARISON_OPERATORS.IN,
            property: "d",
            values: ["A", "B"],
            matchCase: false
        });
    });

    it("throws clear errors on invalid JSON rules", () => {
        expect(() => parseJsonFilter(null)).to.throw("non-null object");
        expect(() => parseJsonFilter({})).to.throw("non-empty \"operator\"");
        expect(() => parseJsonFilter({operator: "unknown", property: "a", value: 1})).to.throw("Unsupported JSON filter operator");
        expect(() => parseJsonFilter({operator: "AND", conditions: []})).to.throw("non-empty \"conditions\"");
        expect(() => parseJsonFilter({operator: "NOT"})).to.throw("requires a \"condition\"");
        expect(() => parseJsonFilter({operator: "eq", value: 1})).to.throw("non-empty \"property\"");
        expect(() => parseJsonFilter({operator: "between", property: "a", lower: 1})).to.throw("requires \"lower\" and \"upper\"");
        expect(() => parseJsonFilter({operator: "in", property: "a", values: "nope"})).to.throw("requires a \"values\" array");
        expect(() => parseJsonFilter({operator: "like", property: "a"})).to.throw("requires a \"value\" pattern");
        expect(() => parseJsonFilter({operator: "eq", property: "a"})).to.throw("requires a \"value\"");
    });
});
