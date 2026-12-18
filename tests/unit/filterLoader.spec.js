import {expect} from "chai";
import sinon from "sinon";
import {loadFilterAst, clearFilterCache} from "../../core/filterLoader.js";

describe("addons/localWfsFilter/core/filterLoader.js", () => {
    afterEach(() => {
        clearFilterCache();
        sinon.restore();
    });

    it("fetches and parses XML filter once per session (Promise cache)", async () => {
        const xmlBody = `
                <Filter>
                    <PropertyIsEqualTo>
                        <PropertyName>typ</PropertyName>
                        <Literal>Grundschule</Literal>
                    </PropertyIsEqualTo>
                </Filter>
            `,
            fetchStub = sinon.stub(globalThis, "fetch").resolves({
                ok: true,
                status: 200,
                text: async () => xmlBody
            }),
            config = {type: "xml", url: "./resources/filters/schulen.xml"};

        const [ast1, ast2] = await Promise.all([
            loadFilterAst(config),
            loadFilterAst(config)
        ]);

        expect(fetchStub.calledOnceWithExactly("./resources/filters/schulen.xml")).to.be.true;
        expect(ast1).to.deep.equal(ast2);
        expect(ast1.property).to.equal("typ");
    });

    it("parses inline JSON filter rules", async () => {
        const ast = await loadFilterAst({
            type: "json",
            rule: {property: "aktiv", operator: "eq", value: true}
        });

        expect(ast).to.deep.equal({
            type: "comparison",
            operator: "eq",
            property: "aktiv",
            value: true,
            matchCase: true
        });
    });

    it("rejects on HTTP error or invalid configuration", async () => {
        sinon.stub(globalThis, "fetch").resolves({
            ok: false,
            status: 404,
            text: async () => "Not Found"
        });

        let caughtError = null;

        try {
            await loadFilterAst({type: "xml", url: "./missing.xml"});
        }
        catch (err) {
            caughtError = err;
        }

        expect(caughtError).to.be.an("error");
        expect(caughtError.message).to.include("HTTP 404");
    });
});
