import {parseXmlFilter} from "./xmlFilterParser.js";
import {parseJsonFilter} from "./jsonFilterParser.js";

const xmlAstCache = new Map();

/**
 * Clears the in-memory XML filter cache (primarily for testing).
 * @returns {void}
 */
export function clearFilterCache () {
    xmlAstCache.clear();
}

/**
 * Fetches and parses an OGC XML filter from a URL, caching the Promise per URL.
 * @param {string} url The URL of the XML filter file.
 * @returns {Promise<Object>} Promise resolving to the parsed filter AST.
 */
function loadXmlFilterFromUrl (url) {
    if (xmlAstCache.has(url)) {
        return xmlAstCache.get(url);
    }

    const promise = (async () => {
        const response = await fetch(url);

        if (!response.ok) {
            throw new Error(`HTTP ${response.status} while fetching XML filter "${url}"`);
        }

        const xmlText = await response.text();

        return parseXmlFilter(xmlText);
    })();

    xmlAstCache.set(url, promise);

    return promise;
}

/**
 * Loads and parses a layer's localFilter configuration into an internal AST.
 * @param {Object} localFilterConfig The layer's localFilter configuration object.
 * @returns {Promise<Object>} Promise resolving to the parsed filter AST.
 */
export async function loadFilterAst (localFilterConfig) {
    if (!localFilterConfig || typeof localFilterConfig !== "object") {
        throw new Error("Invalid localFilter configuration");
    }

    if (localFilterConfig.type === "xml") {
        if (typeof localFilterConfig.url !== "string" || localFilterConfig.url.trim() === "") {
            throw new Error("XML localFilter requires a non-empty \"url\"");
        }

        return loadXmlFilterFromUrl(localFilterConfig.url);
    }

    if (localFilterConfig.type === "json") {
        return parseJsonFilter(localFilterConfig.rule);
    }

    throw new Error(`Unsupported localFilter type: "${localFilterConfig.type}"`);
}

export default {
    loadFilterAst,
    clearFilterCache
};
