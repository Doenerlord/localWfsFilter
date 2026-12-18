import {expect} from "chai";
import sinon from "sinon";
import {initLayerFilterManager} from "../../integration/layerFilterManager.js";

describe("addons/localWfsFilter/index.js", () => {
    afterEach(() => {
        sinon.restore();
    });

    it("logs '[localWfsFilter] Initialized' on initialization", async () => {
        const debugStub = sinon.stub(console, "debug");

        await import("../../index.js");
        initLayerFilterManager();

        expect(debugStub.calledWith("[localWfsFilter] Initialized")).to.be.true;
    });
});
