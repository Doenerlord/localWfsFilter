import {expect} from "chai";
import sinon from "sinon";
import {loadFilterAst, clearFilterCache} from "../../core/filterLoader.js";

describe("addons/localWfsFilter/core/filterLoader.js", () => {
    afterEach(() => {
        clearFilterCache();
        sinon.restore();
    });

    it("fetches and parses XML filter once per session for parallel and sequential calls", async () => {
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
            ]),
            ast3 = await loadFilterAst(config);

        expect(fetchStub.calledOnceWithExactly("./resources/filters/schulen.xml")).to.be.true;
        expect(ast1).to.deep.equal(ast2);
        expect(ast1).to.deep.equal(ast3);
        expect(ast1.property).to.equal("typ");
    });

    it("fetches distinct XML URLs independently", async () => {
        const fetchStub = sinon.stub(globalThis, "fetch").callsFake(async url => ({
            ok: true,
            status: 200,
            text: async () => `<Filter><PropertyIsNull><PropertyName>${url}</PropertyName></PropertyIsNull></Filter>`
        }));

        const astA = await loadFilterAst({type: "xml", url: "./a.xml"}),
            astB = await loadFilterAst({type: "xml", url: "./b.xml"});

        expect(fetchStub.calledTwice).to.be.true;
        expect(astA.property).to.equal("./a.xml");
        expect(astB.property).to.equal("./b.xml");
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

    it("rejects on HTTP 404, network error, malformed XML, and invalid config", async () => {
        const fetchStub = sinon.stub(globalThis, "fetch");

        fetchStub.onCall(0).resolves({ok: false, status: 404, text: async () => "Not Found"});
        fetchStub.onCall(1).rejects(new Error("Network failure"));
        fetchStub.onCall(2).resolves({ok: true, status: 200, text: async () => "<Filter><Broken"});

        for (const [cfg, expectedMsg] of [
            [{type: "xml", url: "./missing.xml"}, "HTTP 404"],
            [{type: "xml", url: "./offline.xml"}, "Network failure"],
            [{type: "xml", url: "./malformed.xml"}, "Invalid XML"],
            [{type: "xml", url: ""}, "non-empty \"url\""],
            [{type: "yaml"}, "Unsupported localFilter type"],
            [null, "Invalid localFilter configuration"]
        ]) {
            let caughtError = null;

            try {
                await loadFilterAst(cfg);
            }
            catch (err) {
                caughtError = err;
            }

            expect(caughtError).to.be.an("error");
            expect(caughtError.message).to.include(expectedMsg);
        }
    });
});
