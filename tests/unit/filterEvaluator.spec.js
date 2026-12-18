import {expect} from "chai";
import {evaluateFilter} from "../../core/filterEvaluator.js";
import {parseXmlFilter} from "../../core/xmlFilterParser.js";
import {parseJsonFilter} from "../../core/jsonFilterParser.js";

describe("addons/localWfsFilter/core/filterEvaluator.js", () => {
    it("evaluates eq and neq with matchCase and tolerant numeric comparison", () => {
        const eqCaseSensitive = parseJsonFilter({property: "schulform", operator: "eq", value: "Grundschule"}),
            eqCaseInsensitive = parseJsonFilter({property: "schulform", operator: "eq", value: "grundschule", matchCase: false}),
            eqNumeric = parseJsonFilter({property: "plz", operator: "eq", value: "20095"}),
            neqRule = parseJsonFilter({property: "status", operator: "neq", value: "geschlossen"});

        expect(evaluateFilter(eqCaseSensitive, {schulform: "Grundschule"})).to.be.true;
        expect(evaluateFilter(eqCaseSensitive, {schulform: "grundschule"})).to.be.false;
        expect(evaluateFilter(eqCaseInsensitive, {schulform: "Grundschule"})).to.be.true;
        expect(evaluateFilter(eqNumeric, {plz: 20095})).to.be.true;
        expect(evaluateFilter(neqRule, {status: "aktiv"})).to.be.true;
        expect(evaluateFilter(neqRule, {status: "geschlossen"})).to.be.false;
    });

    it("handles missing (undefined), null, and empty string properties", () => {
        const isNullRule = parseJsonFilter({property: "hinweis", operator: "isNull"}),
            eqRule = parseJsonFilter({property: "hinweis", operator: "eq", value: "test"}),
            neqRule = parseJsonFilter({property: "hinweis", operator: "neq", value: "test"}),
            gtRule = parseJsonFilter({property: "zahl", operator: "gt", value: 0});

        expect(evaluateFilter(isNullRule, {})).to.be.true;
        expect(evaluateFilter(isNullRule, {hinweis: null})).to.be.true;
        expect(evaluateFilter(isNullRule, {hinweis: ""})).to.be.true;
        expect(evaluateFilter(isNullRule, {hinweis: "abc"})).to.be.false;

        expect(evaluateFilter(eqRule, {})).to.be.false;
        expect(evaluateFilter(neqRule, {})).to.be.false;
        expect(evaluateFilter(gtRule, {zahl: null})).to.be.false;
    });

    it("evaluates numeric vs lexicographical comparisons and between", () => {
        const gtNumeric = parseJsonFilter({property: "anzahl", operator: "gt", value: "2"}),
            ltDate = parseJsonFilter({property: "datum", operator: "lt", value: "2026-06-01"}),
            betweenRule = parseJsonFilter({property: "baujahr", operator: "between", lower: 1990, upper: 2020});

        expect(evaluateFilter(gtNumeric, {anzahl: "10"})).to.be.true;
        expect(evaluateFilter(gtNumeric, {anzahl: 1})).to.be.false;
        expect(evaluateFilter(ltDate, {datum: "2026-01-15"})).to.be.true;
        expect(evaluateFilter(ltDate, {datum: "2026-12-01"})).to.be.false;

        expect(evaluateFilter(betweenRule, {baujahr: 1990})).to.be.true;
        expect(evaluateFilter(betweenRule, {baujahr: "2020"})).to.be.true;
        expect(evaluateFilter(betweenRule, {baujahr: 1989})).to.be.false;
        expect(evaluateFilter(betweenRule, {baujahr: 2021})).to.be.false;
    });

    it("evaluates like with wildcards, escapeChar, matchCase, and ReDoS safety", () => {
        const likeDefault = parseJsonFilter({property: "name", operator: "like", value: "Schule ?*"}),
            likeInsensitive = parseJsonFilter({property: "name", operator: "like", value: "*gymnasium*", matchCase: false}),
            likeEscaped = parseJsonFilter({
                property: "code",
                operator: "like",
                value: "100\\%_?",
                wildCard: "%",
                singleChar: "_",
                escapeChar: "\\"
            }),
            redosLike = parseJsonFilter({
                property: "text",
                operator: "like",
                value: "*a*a*a*a*a*a*a*a*a*a*a*a*b"
            });

        expect(evaluateFilter(likeDefault, {name: "Schule A1"})).to.be.true;
        expect(evaluateFilter(likeDefault, {name: "Schule "})).to.be.false;
        expect(evaluateFilter(likeInsensitive, {name: "Stadtteil-Gymnasium Mitte"})).to.be.true;
        expect(evaluateFilter(likeEscaped, {code: "100%A?"})).to.be.true;
        expect(evaluateFilter(likeEscaped, {code: "1000A?"})).to.be.false;

        const start = Date.now();

        expect(evaluateFilter(redosLike, {text: "a".repeat(200)})).to.be.false;
        expect(Date.now() - start).to.be.lessThan(50);
    });

    it("evaluates in operator and complex nested XML filters end-to-end", () => {
        const inRule = parseJsonFilter({property: "bezirk", operator: "in", values: ["Mitte", "Altona"], matchCase: false}),
            xml = `
                <ogc:Filter xmlns:ogc="http://www.opengis.net/ogc">
                    <ogc:And>
                        <ogc:Or>
                            <ogc:PropertyIsEqualTo matchCase="false">
                                <ogc:PropertyName>schulform</ogc:PropertyName>
                                <ogc:Literal>Grundschule</ogc:Literal>
                            </ogc:PropertyIsEqualTo>
                            <ogc:PropertyIsEqualTo>
                                <ogc:PropertyName>schulform</ogc:PropertyName>
                                <ogc:Literal>Stadtteilschule</ogc:Literal>
                            </ogc:PropertyIsEqualTo>
                        </ogc:Or>
                        <ogc:Not>
                            <ogc:PropertyIsEqualTo>
                                <ogc:PropertyName>status</ogc:PropertyName>
                                <ogc:Literal>geschlossen</ogc:Literal>
                            </ogc:PropertyIsEqualTo>
                        </ogc:Not>
                    </ogc:And>
                </ogc:Filter>
            `,
            xmlAst = parseXmlFilter(xml);

        expect(evaluateFilter(inRule, {bezirk: "altona"})).to.be.true;
        expect(evaluateFilter(inRule, {bezirk: "Wandsbek"})).to.be.false;

        expect(evaluateFilter(xmlAst, {schulform: "grundschule", status: "aktiv"})).to.be.true;
        expect(evaluateFilter(xmlAst, {schulform: "Grundschule", status: "geschlossen"})).to.be.false;
        expect(evaluateFilter(xmlAst, {schulform: "Gymnasium", status: "aktiv"})).to.be.false;
    });

    it("resolves namespace-prefixed property names from wfs:GetFeature XML filters", () => {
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

        expect(evaluateFilter(ast, {GROBDATIERUNG: "Hoch- und Spätmittelalter"})).to.be.true;
        expect(evaluateFilter(ast, {"ogdwien:GROBDATIERUNG": "Spätmittelalter"})).to.be.true;
        expect(evaluateFilter(ast, {GROBDATIERUNG: "Römerzeit"})).to.be.false;
    });

    it("evaluates 10,000 features well within 50ms", () => {
        const ast = parseJsonFilter({
                operator: "AND",
                conditions: [
                    {property: "schulform", operator: "eq", value: "Grundschule", matchCase: false},
                    {property: "kapazitaet", operator: "gte", value: 100}
                ]
            }),
            dataset = Array.from({length: 10000}, (_, idx) => ({
                schulform: idx % 2 === 0 ? "Grundschule" : "Gymnasium",
                kapazitaet: 50 + (idx % 200)
            })),
            start = performance.now();

        let matches = 0;

        for (let i = 0; i < dataset.length; i++) {
            if (evaluateFilter(ast, dataset[i])) {
                matches++;
            }
        }

        const elapsed = performance.now() - start;

        expect(matches).to.be.greaterThan(0);
        expect(elapsed).to.be.lessThan(50);
    });
});
