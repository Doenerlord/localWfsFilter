import {expect} from "chai";
import {parseXmlFilter} from "../../core/xmlFilterParser.js";
import {AST_NODE_TYPES, COMPARISON_OPERATORS, LOGICAL_OPERATORS} from "../../core/astTypes.js";

describe("addons/localWfsFilter/core/xmlFilterParser.js", () => {
    it("parses OGC 1.1.0 Filter with ogc: prefix and PropertyName", () => {
        const xml = `
            <ogc:Filter xmlns:ogc="http://www.opengis.net/ogc">
                <ogc:PropertyIsEqualTo matchCase="false">
                    <ogc:PropertyName>schulform</ogc:PropertyName>
                    <ogc:Literal>Grundschule</ogc:Literal>
                </ogc:PropertyIsEqualTo>
            </ogc:Filter>
        `,
            ast = parseXmlFilter(xml);

        expect(ast).to.deep.equal({
            type: AST_NODE_TYPES.COMPARISON,
            operator: COMPARISON_OPERATORS.EQ,
            property: "schulform",
            value: "Grundschule",
            matchCase: false
        });
    });

    it("parses OGC 2.0 Filter with fes: prefix and ValueReference", () => {
        const xml = `
            <fes:Filter xmlns:fes="http://www.opengis.net/fes/2.0">
                <fes:And>
                    <fes:PropertyIsGreaterThanOrEqualTo>
                        <fes:ValueReference>kapazitaet</fes:ValueReference>
                        <fes:Literal>100</fes:Literal>
                    </fes:PropertyIsGreaterThanOrEqualTo>
                    <fes:Not>
                        <fes:PropertyIsNull>
                            <fes:ValueReference>name</fes:ValueReference>
                        </fes:PropertyIsNull>
                    </fes:Not>
                </fes:And>
            </fes:Filter>
        `,
            ast = parseXmlFilter(xml);

        expect(ast).to.deep.equal({
            type: AST_NODE_TYPES.LOGICAL,
            operator: LOGICAL_OPERATORS.AND,
            children: [
                {
                    type: AST_NODE_TYPES.COMPARISON,
                    operator: COMPARISON_OPERATORS.GTE,
                    property: "kapazitaet",
                    value: "100"
                },
                {
                    type: AST_NODE_TYPES.LOGICAL,
                    operator: LOGICAL_OPERATORS.NOT,
                    child: {
                        type: AST_NODE_TYPES.COMPARISON,
                        operator: COMPARISON_OPERATORS.IS_NULL,
                        property: "name"
                    }
                }
            ]
        });
    });

    it("parses XML without namespace prefixes and without outer Filter element", () => {
        const xml = `
            <Or>
                <PropertyIsLessThan>
                    <PropertyName>alter</PropertyName>
                    <Literal>18</Literal>
                </PropertyIsLessThan>
                <PropertyIsLessThanOrEqualTo>
                    <PropertyName>punkte</PropertyName>
                    <Literal>50</Literal>
                </PropertyIsLessThanOrEqualTo>
                <PropertyIsGreaterThan>
                    <PropertyName>level</PropertyName>
                    <Literal>3</Literal>
                </PropertyIsGreaterThan>
                <PropertyIsNotEqualTo>
                    <PropertyName>status</PropertyName>
                    <Literal>geschlossen</Literal>
                </PropertyIsNotEqualTo>
            </Or>
        `,
            ast = parseXmlFilter(xml);

        expect(ast.type).to.equal(AST_NODE_TYPES.LOGICAL);
        expect(ast.operator).to.equal(LOGICAL_OPERATORS.OR);
        expect(ast.children.map(c => c.operator)).to.deep.equal([
            COMPARISON_OPERATORS.LT,
            COMPARISON_OPERATORS.LTE,
            COMPARISON_OPERATORS.GT,
            COMPARISON_OPERATORS.NEQ
        ]);
        expect(ast.children[3].matchCase).to.be.true;
    });

    it("parses PropertyIsBetween", () => {
        const xml = `
            <Filter>
                <PropertyIsBetween>
                    <PropertyName>baujahr</PropertyName>
                    <LowerBoundary><Literal>1990</Literal></LowerBoundary>
                    <UpperBoundary><Literal>2020</Literal></UpperBoundary>
                </PropertyIsBetween>
            </Filter>
        `,
            ast = parseXmlFilter(xml);

        expect(ast).to.deep.equal({
            type: AST_NODE_TYPES.COMPARISON,
            operator: COMPARISON_OPERATORS.BETWEEN,
            property: "baujahr",
            lower: "1990",
            upper: "2020"
        });
    });

    it("parses PropertyIsLike with default and custom wildcard attributes", () => {
        const defaultXml = `
            <Filter>
                <PropertyIsLike>
                    <PropertyName>titel</PropertyName>
                    <Literal>*Schule?</Literal>
                </PropertyIsLike>
            </Filter>
        `,
            customXml = `
            <Filter>
                <PropertyIsLike wildCard="%" singleChar="_" escapeChar="!" matchCase="false">
                    <PropertyName>titel</PropertyName>
                    <Literal>%Grund_!%</Literal>
                </PropertyIsLike>
            </Filter>
        `;

        expect(parseXmlFilter(defaultXml)).to.deep.equal({
            type: AST_NODE_TYPES.COMPARISON,
            operator: COMPARISON_OPERATORS.LIKE,
            property: "titel",
            pattern: "*Schule?",
            wildCard: "*",
            singleChar: "?",
            escapeChar: "\\",
            matchCase: true
        });

        expect(parseXmlFilter(customXml)).to.deep.equal({
            type: AST_NODE_TYPES.COMPARISON,
            operator: COMPARISON_OPERATORS.LIKE,
            property: "titel",
            pattern: "%Grund_!%",
            wildCard: "%",
            singleChar: "_",
            escapeChar: "!",
            matchCase: false
        });
    });

    it("parses ogc:Filter nested inside wfs:GetFeature and wfs:Query", () => {
        const xml = `
            <wfs:GetFeature service="WFS" version="1.1.0"
                xmlns:ogdwien="https://www.wien.gv.at/ogdwien"
                xmlns:wfs="http://www.opengis.net/wfs"
                xmlns:ogc="http://www.opengis.net/ogc">
                <wfs:Query typeName="ogdwien:ARCHAEODATIERUNGOGD" srsName="EPSG:3857">
                    <ogc:Filter>
                        <ogc:PropertyIsLike wildCard="*" singleChar="." escapeChar="!">
                            <ogc:PropertyName>ogdwien:GROBDATIERUNG</ogc:PropertyName>
                            <ogc:Literal>*Spätmittelalter*</ogc:Literal>
                        </ogc:PropertyIsLike>
                    </ogc:Filter>
                </wfs:Query>
            </wfs:GetFeature>
        `,
            ast = parseXmlFilter(xml);

        expect(ast).to.deep.equal({
            type: AST_NODE_TYPES.COMPARISON,
            operator: COMPARISON_OPERATORS.LIKE,
            property: "ogdwien:GROBDATIERUNG",
            pattern: "*Spätmittelalter*",
            wildCard: "*",
            singleChar: ".",
            escapeChar: "!",
            matchCase: true
        });
    });

    it("throws clear errors on invalid XML or unsupported operators", () => {
        expect(() => parseXmlFilter("")).to.throw("non-empty string");
        expect(() => parseXmlFilter(null)).to.throw("non-empty string");
        expect(() => parseXmlFilter("<Filter><Broken")).to.throw("Invalid XML");
        expect(() => parseXmlFilter("<Filter></Filter>")).to.throw("exactly one root condition");
        expect(() => parseXmlFilter("<Filter><UnknownOp /></Filter>")).to.throw("Unsupported XML filter operator");
        expect(() => parseXmlFilter("<Filter><And></And></Filter>")).to.throw("at least one child");
        expect(() => parseXmlFilter("<Filter><Not></Not></Filter>")).to.throw("exactly one child");
        expect(() => parseXmlFilter("<Filter><PropertyIsEqualTo><Literal>1</Literal></PropertyIsEqualTo></Filter>")).to.throw("Missing PropertyName");
        expect(() => parseXmlFilter("<Filter><PropertyIsEqualTo><PropertyName>a</PropertyName></PropertyIsEqualTo></Filter>")).to.throw("Missing Literal");
        expect(() => parseXmlFilter("<Filter><PropertyIsEqualTo matchCase=\"maybe\"><PropertyName>a</PropertyName><Literal>1</Literal></PropertyIsEqualTo></Filter>")).to.throw("Invalid matchCase");
        expect(() => parseXmlFilter("<Filter><PropertyIsBetween><PropertyName>a</PropertyName><LowerBoundary><Literal>1</Literal></LowerBoundary></PropertyIsBetween></Filter>")).to.throw("Missing <UpperBoundary>");
    });
});
