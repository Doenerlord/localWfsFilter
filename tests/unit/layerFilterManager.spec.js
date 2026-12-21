import {expect} from "chai";
import sinon from "sinon";
import VectorSource from "ol/source/Vector.js";
import Cluster from "ol/source/Cluster.js";
import Feature from "ol/Feature.js";
import Point from "ol/geom/Point.js";
import {
    attachFilterToLayer,
    initLayerFilterManager,
    resolveRawVectorSource
} from "../../integration/layerFilterManager.js";
import {clearFilterCache} from "../../core/filterLoader.js";

/**
 * Helper to create an OpenLayers Feature with given properties.
 * @param {Object} props Feature properties.
 * @returns {Feature} OpenLayers Feature instance.
 */
function makeFeature (props) {
    return new Feature({
        geometry: new Point([10, 53]),
        ...props
    });
}

describe("addons/localWfsFilter/integration/layerFilterManager.js", () => {
    afterEach(() => {
        clearFilterCache();
        sinon.restore();
    });

    it("unwraps ol/source/Cluster to its inner VectorSource", () => {
        const rawSource = new VectorSource(),
            clusterSource = new Cluster({source: rawSource, distance: 40});

        expect(resolveRawVectorSource(clusterSource)).to.equal(rawSource);
        expect(resolveRawVectorSource(rawSource)).to.equal(rawSource);
    });

    it("leaves layers without localFilter completely untouched", async () => {
        const rawSource = new VectorSource({
                features: [makeFeature({schulform: "Gymnasium"})]
            }),
            mpLayer = {
                attributes: {id: "unconfigured_layer"},
                getLayer: () => ({getSource: () => rawSource})
            };

        await attachFilterToLayer(mpLayer);
        rawSource.dispatchEvent("featuresloadend");

        expect(rawSource.getFeatures()).to.have.lengthOf(1);
    });

    it("filters features on VectorSource and supports repeated bbox reloads without loops", async () => {
        const rawSource = new VectorSource(),
            mpLayer = {
                attributes: {
                    id: "schulen_wfs",
                    localFilter: {
                        type: "json",
                        rule: {property: "schulform", operator: "eq", value: "Grundschule", matchCase: false}
                    }
                },
                getLayer: () => ({getSource: () => rawSource})
            };

        await attachFilterToLayer(mpLayer);

        // First load (e.g. initial bbox)
        const f1 = makeFeature({id: 1, schulform: "grundschule"}),
            f2 = makeFeature({id: 2, schulform: "Gymnasium"});

        rawSource.addFeatures([f1, f2]);
        rawSource.dispatchEvent("featuresloadend");

        expect(rawSource.getFeatures()).to.have.lengthOf(1);
        expect(rawSource.getFeatures()[0].get("id")).to.equal(1);

        // Second load (e.g. bbox pan/zoom)
        const f3 = makeFeature({id: 3, schulform: "Grundschule"}),
            f4 = makeFeature({id: 4, schulform: "Realschule"});

        rawSource.addFeatures([f3, f4]);
        rawSource.dispatchEvent("featuresloadend");

        expect(rawSource.getFeatures()).to.have.lengthOf(2);
        expect(rawSource.getFeatures().map(f => f.get("id"))).to.deep.equal([1, 3]);
    });

    it("filters inner VectorSource when layer uses ol/source/Cluster", async () => {
        const rawSource = new VectorSource(),
            clusterSource = new Cluster({source: rawSource, distance: 40}),
            mpLayer = {
                attributes: {
                    id: "clustered_wfs",
                    localFilter: {
                        type: "json",
                        rule: {property: "status", operator: "neq", value: "geschlossen"}
                    }
                },
                getLayer: () => ({getSource: () => clusterSource})
            };

        await attachFilterToLayer(mpLayer);

        rawSource.addFeatures([
            makeFeature({id: 1, status: "aktiv"}),
            makeFeature({id: 2, status: "geschlossen"})
        ]);
        rawSource.dispatchEvent("featuresloadend");

        expect(rawSource.getFeatures()).to.have.lengthOf(1);
        expect(rawSource.getFeatures()[0].get("id")).to.equal(1);
    });

    it("handles failSafe 'hideAll' and 'showAll' on broken XML filters and logs errors", async () => {
        const errorStub = sinon.stub(console, "error"),
            hideSource = new VectorSource({features: [makeFeature({id: 1})]}),
            showSource = new VectorSource({features: [makeFeature({id: 2})]}),
            hideLayer = {
                attributes: {
                    id: "broken_hide",
                    localFilter: {type: "xml", url: "./broken.xml", failSafe: "hideAll"}
                },
                getLayer: () => ({getSource: () => hideSource})
            },
            showLayer = {
                attributes: {
                    id: "broken_show",
                    localFilter: {type: "xml", url: "./broken2.xml", failSafe: "showAll"}
                },
                getLayer: () => ({getSource: () => showSource})
            };

        sinon.stub(globalThis, "fetch").resolves({
            ok: false,
            status: 500,
            text: async () => "Error"
        });

        await attachFilterToLayer(hideLayer);
        await attachFilterToLayer(showLayer);

        expect(hideSource.getFeatures()).to.have.lengthOf(0);
        expect(showSource.getFeatures()).to.have.lengthOf(1);
        expect(errorStub.calledWithMatch("[localWfsFilter] Layer \"broken_hide\":")).to.be.true;
        expect(errorStub.calledWithMatch("[localWfsFilter] Layer \"broken_show\":")).to.be.true;
    });

    it("defaults failSafe to 'hideAll' on network error and warns on unknown failSafe value", async () => {
        const errorStub = sinon.stub(console, "error"),
            warnStub = sinon.stub(console, "warn"),
            defaultSource = new VectorSource({features: [makeFeature({id: 1})]}),
            unknownFailSafeSource = new VectorSource({features: [makeFeature({id: 2})]}),
            defaultLayer = {
                attributes: {
                    id: "network_err_layer",
                    localFilter: {type: "xml", url: "./offline.xml"}
                },
                getLayer: () => ({getSource: () => defaultSource})
            },
            unknownLayer = {
                attributes: {
                    id: "unknown_failsafe_layer",
                    localFilter: {type: "xml", url: "./offline.xml", failSafe: "invalidMode"}
                },
                getLayer: () => ({getSource: () => unknownFailSafeSource})
            };

        sinon.stub(globalThis, "fetch").rejects(new Error("Network failure"));

        await attachFilterToLayer(defaultLayer);
        await attachFilterToLayer(unknownLayer);

        expect(defaultSource.getFeatures()).to.have.lengthOf(0);
        expect(unknownFailSafeSource.getFeatures()).to.have.lengthOf(0);
        expect(errorStub.calledWithMatch("[localWfsFilter] Layer \"network_err_layer\": Network failure")).to.be.true;
        expect(warnStub.calledWithMatch("[localWfsFilter] Layer \"unknown_failsafe_layer\": Unknown failSafe")).to.be.true;
    });

    it("hooks into layers added later via Maps/addLayer action", async () => {
        sinon.stub(console, "debug");

        let subscribedCallback = null;
        const rawSource = new VectorSource(),
            mpLayer = {
                attributes: {
                    id: "late_layer",
                    localFilter: {
                        type: "json",
                        rule: {property: "aktiv", operator: "eq", value: true}
                    }
                },
                getLayer: () => ({getSource: () => rawSource})
            },
            mockStore = {
                subscribeAction: cb => {
                    subscribedCallback = cb;
                    return () => {
                        subscribedCallback = null;
                    };
                }
            },
            mockCollection = {
                getLayers: () => [],
                getLayerById: id => id === "late_layer" ? mpLayer : undefined
            };

        initLayerFilterManager(mockStore, mockCollection);

        expect(subscribedCallback).to.be.a("function");

        subscribedCallback({
            type: "Maps/addLayer",
            payload: {get: key => key === "id" ? "late_layer" : undefined}
        });

        // Allow async attachFilterToLayer to finish
        await Promise.resolve();
        await Promise.resolve();

        rawSource.addFeatures([
            makeFeature({id: 1, aktiv: true}),
            makeFeature({id: 2, aktiv: false})
        ]);
        rawSource.dispatchEvent("featuresloadend");

        expect(rawSource.getFeatures()).to.have.lengthOf(1);
        expect(rawSource.getFeatures()[0].get("id")).to.equal(1);
    });

    it("filters two layers sharing the same WFS service independently", async () => {
        const sourceA = new VectorSource(),
            sourceB = new VectorSource(),
            layerA = {
                attributes: {
                    id: "wfs_grundschulen",
                    url: "https://example.org/wfs",
                    localFilter: {type: "json", rule: {property: "typ", operator: "eq", value: "Grundschule"}}
                },
                getLayer: () => ({getSource: () => sourceA})
            },
            layerB = {
                attributes: {
                    id: "wfs_gymnasien",
                    url: "https://example.org/wfs",
                    localFilter: {type: "json", rule: {property: "typ", operator: "eq", value: "Gymnasium"}}
                },
                getLayer: () => ({getSource: () => sourceB})
            };

        /**
         * Creates a fresh pair of test features.
         * @returns {Feature[]} Array of features.
         */
        function sharedFeatures () {
            return [
                makeFeature({id: 1, typ: "Grundschule"}),
                makeFeature({id: 2, typ: "Gymnasium"})
            ];
        }

        await attachFilterToLayer(layerA);
        await attachFilterToLayer(layerB);

        sourceA.addFeatures(sharedFeatures());
        sourceB.addFeatures(sharedFeatures());
        sourceA.dispatchEvent("featuresloadend");
        sourceB.dispatchEvent("featuresloadend");

        expect(sourceA.getFeatures().map(f => f.get("typ"))).to.deep.equal(["Grundschule"]);
        expect(sourceB.getFeatures().map(f => f.get("typ"))).to.deep.equal(["Gymnasium"]);
    });

    it("recursively attaches filters to child layers of GROUP layers", async () => {
        const filteredSource = new VectorSource(),
            unfilteredSource = new VectorSource(),
            filteredChild = {
                attributes: {
                    id: "group_child_filtered",
                    localFilter: {type: "json", rule: {property: "aktiv", operator: "eq", value: true}}
                },
                getLayer: () => ({getSource: () => filteredSource})
            },
            unfilteredChild = {
                attributes: {id: "group_child_unfiltered"},
                getLayer: () => ({getSource: () => unfilteredSource})
            },
            groupLayer = {
                attributes: {id: "test_group", typ: "GROUP"},
                getLayerSource: () => [filteredChild, unfilteredChild]
            };

        await attachFilterToLayer(groupLayer);

        filteredSource.addFeatures([
            makeFeature({id: 1, aktiv: true}),
            makeFeature({id: 2, aktiv: false})
        ]);
        unfilteredSource.addFeatures([
            makeFeature({id: 3, aktiv: true}),
            makeFeature({id: 4, aktiv: false})
        ]);
        filteredSource.dispatchEvent("featuresloadend");
        unfilteredSource.dispatchEvent("featuresloadend");

        expect(filteredSource.getFeatures().map(f => f.get("id"))).to.deep.equal([1]);
        expect(unfilteredSource.getFeatures().map(f => f.get("id"))).to.deep.equal([3, 4]);
    });
});
