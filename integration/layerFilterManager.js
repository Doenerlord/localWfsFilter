import store from "@appstore/index.js";
import layerCollection from "@core/layers/js/layerCollection.js";
import {evaluateFilter} from "../core/filterEvaluator.js";
import {loadFilterAst} from "../core/filterLoader.js";

const filteredSources = new WeakSet();

/**
 * Custom event dispatched on the raw VectorSource after static local filtering completes.
 * Used by companion add-ons (e.g. dynamicWfsFilter) to snapshot only pre-filtered features.
 * @type {string}
 */
export const LOCAL_FILTER_APPLIED_EVENT = "localFilter:applied";

/**
 * Resolves the underlying raw VectorSource (unwrapping ol/source/Cluster if present).
 * @param {Object|null|undefined} source The OpenLayers layer source.
 * @returns {Object|null} The raw VectorSource or null if unavailable.
 */
export function resolveRawVectorSource (source) {
    if (!source) {
        return null;
    }
    if (typeof source.getSource === "function") {
        return source.getSource();
    }
    return source;
}

/**
 * Filters features in a VectorSource using the evaluated AST or applies failSafe behavior.
 * @param {Object} source The raw OpenLayers VectorSource.
 * @param {Object|null} ast The parsed filter AST, or null if loading/parsing failed.
 * @param {string} failSafe Fail-safe mode ("hideAll" or "showAll").
 * @returns {void}
 */
export function applyFilterToSource (source, ast, failSafe = "hideAll") {
    if (!source || typeof source.getFeatures !== "function") {
        return;
    }

    if (!ast) {
        if (failSafe === "hideAll") {
            const existing = [...source.getFeatures()];

            existing.forEach(feature => {
                source.removeFeature(feature);
            });
        }
        source.localFilterApplied = true;
        if (typeof source.dispatchEvent === "function") {
            source.dispatchEvent(LOCAL_FILTER_APPLIED_EVENT);
        }
        return;
    }

    const features = [...source.getFeatures()];

    features.forEach(feature => {
        const properties = typeof feature.getProperties === "function" ? feature.getProperties() : {};

        if (!evaluateFilter(ast, properties)) {
            source.removeFeature(feature);
        }
    });

    source.localFilterApplied = true;
    if (typeof source.dispatchEvent === "function") {
        source.dispatchEvent(LOCAL_FILTER_APPLIED_EVENT);
    }
}

/**
 * Attaches client-side filtering to a single Masterportal layer if configured with localFilter.
 * @param {Object} layer Masterportal layer instance from layerCollection.
 * @returns {Promise<void>} Promise that resolves once initial filter setup completes.
 */
export async function attachFilterToLayer (layer) {
    const childLayers = typeof layer?.getLayerSource === "function" ? layer.getLayerSource() : null;

    if (Array.isArray(childLayers)) {
        await Promise.all(childLayers.map(child => attachFilterToLayer(child)));
        return;
    }

    const localFilter = layer?.attributes?.localFilter;

    if (!localFilter) {
        return;
    }

    const layerId = layer.attributes?.id ?? "unknown",
        olLayer = typeof layer.getLayer === "function" ? layer.getLayer() : null,
        olSource = olLayer && typeof olLayer.getSource === "function" ? olLayer.getSource() : null,
        rawSource = resolveRawVectorSource(olSource);

    if (!rawSource || typeof rawSource.on !== "function") {
        return;
    }

    if (filteredSources.has(rawSource)) {
        return;
    }
    filteredSources.add(rawSource);

    let failSafe = "hideAll";

    if (localFilter.failSafe === "showAll" || localFilter.failSafe === "hideAll") {
        failSafe = localFilter.failSafe;
    }
    else if (localFilter.failSafe !== undefined) {
        console.warn(`[localWfsFilter] Layer "${layerId}": Unknown failSafe "${localFilter.failSafe}", defaulting to "hideAll".`);
    }

    let resolvedAst = null,
        loadCompleted = false;

    const astPromise = loadFilterAst(localFilter)
        .then(ast => {
            resolvedAst = ast;
            loadCompleted = true;
            return ast;
        })
        .catch(err => {
            loadCompleted = true;
            console.error(`[localWfsFilter] Layer "${layerId}": ${err.message}`);
            return null;
        });

    rawSource.on("featuresloadend", async () => {
        const ast = loadCompleted ? resolvedAst : await astPromise;

        applyFilterToSource(rawSource, ast, failSafe);
    });

    const initialAst = await astPromise;

    if (typeof rawSource.getFeatures === "function" && rawSource.getFeatures().length > 0) {
        applyFilterToSource(rawSource, initialAst, failSafe);
    }
}

/**
 * Processes all layers currently in a layerCollection-like registry.
 * @param {Object} collection Layer collection with getLayers().
 * @returns {void}
 */
export function processExistingLayers (collection) {
    const layers = collection?.getLayers?.() ?? [];

    layers.forEach(layer => {
        attachFilterToLayer(layer);
    });
}

/**
 * Initializes the localWfsFilter layer manager and subscribes to Masterportal layer additions.
 * @param {Object} [appStore=store] Vuex store instance.
 * @param {Object} [collection=layerCollection] Masterportal layerCollection instance.
 * @returns {Function|null} Unsubscribe function if store.subscribeAction is available.
 */
export function initLayerFilterManager (appStore = store, collection = layerCollection) {
    // eslint-disable-next-line no-console
    console.debug("[localWfsFilter] Initialized");

    processExistingLayers(collection);

    if (appStore && typeof appStore.subscribeAction === "function") {
        return appStore.subscribeAction(action => {
            if (action.type === "Maps/addLayer") {
                const olLayer = action.payload,
                    layerId = olLayer && typeof olLayer.get === "function" ? olLayer.get("id") : undefined;

                if (layerId !== undefined) {
                    const mpLayer = collection.getLayerById(layerId);

                    if (mpLayer) {
                        attachFilterToLayer(mpLayer);
                    }
                }
            }
        });
    }

    return null;
}

export default {
    init: initLayerFilterManager,
    attachFilterToLayer,
    applyFilterToSource,
    resolveRawVectorSource
};
