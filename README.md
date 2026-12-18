# localWfsFilter

Clientseitiges Filter-AddOn für das Masterportal (v3.x). Es ersetzt serverseitige WFS-XML-Filter (`wfsFilter`), indem nicht passende Features direkt aus der OpenLayers-`VectorSource` (inkl. `ol/source/Cluster`-Rohdatenquelle) entfernt werden. Dadurch arbeiten Kartenrendering, Clustering, GetFeatureInfo (GFI) und Attributtabellen konsistent auf derselben gefilterten Datenbasis.

## Installation & Aktivierung

1. **AddOn ablegen:** Das Repository unter `addons/localWfsFilter/` im Masterportal-Verzeichnis ablegen.
2. **In `addons/addonsConf.json` registrieren:**
   ```json
   {
     "localWfsFilter": {
       "type": "javascript"
     }
   }
   ```
3. **In der Portal-`config.js` aktivieren:**
   ```js
   const Config = {
       addons: ["localWfsFilter"],
       // ...
   };
   ```

## Konfiguration pro Layer (`services.json` / `config.json`)

Die Filterung wird pro Vektorlayer über das Attribut `localFilter` aktiviert. Layer ohne `localFilter` bleiben vollständig unbeeinflusst.

### Variante A: Bestehende OGC-XML-Filterdatei (Migrationsmodus)

Unterstützt OGC Filter Encoding 1.1.0 (`ogc:`), 2.0 (`fes:`), unpräfigiertes XML sowie `<wfs:GetFeature><wfs:Query><ogc:Filter>...</ogc:Filter></wfs:Query></wfs:GetFeature>`-Wrapper.

```json
{
  "id": "schulen_grundschulen",
  "name": "Grundschulen",
  "url": "https://example.org/wfs",
  "typ": "WFS",
  "featureType": "app:schulen",
  "localFilter": {
    "type": "xml",
    "url": "./resources/filters/grundschulen.xml",
    "failSafe": "hideAll"
  }
}
```

### Variante B: Deklarative JSON-Regeln

```json
{
  "id": "schulen_grundschulen",
  "localFilter": {
    "type": "json",
    "failSafe": "hideAll",
    "rule": {
      "operator": "AND",
      "conditions": [
        { "property": "schulform", "operator": "eq", "value": "Grundschule", "matchCase": false },
        { "property": "status", "operator": "neq", "value": "geschlossen" }
      ]
    }
  }
}
```

### Parameter

| Parameter | Pflicht | Werte | Beschreibung |
| :--- | :--- | :--- | :--- |
| `type` | Ja | `"xml"` \| `"json"` | Format der Filterdefinition |
| `url` | Bei `"xml"` | String | Relative oder absolute URL zur OGC-XML-Filterdatei (pro Session gecacht) |
| `rule` | Bei `"json"` | Objekt | Inline definierter Regelbaum |
| `failSafe` | Nein | `"hideAll"` (Default) \| `"showAll"` | Verhalten bei Lade- oder Parse-Fehlern |

## Migrationsbeispiel (`wfsFilter` -> `localFilter`)

**Vorher (serverseitiger `wfsFilter`):**
```json
{
  "id": "archaeo_spaetmittelalter",
  "name": "Archäologie Spätmittelalter",
  "url": "https://stp.wien.gv.at/geoserverneuogd/ogdwien/ows",
  "typ": "WFS",
  "featureType": "ARCHAEODATIERUNGOGD",
  "wfsFilter": "./resources/filters/archaeo_spaetmittelalter.xml"
}
```

**Nachher (clientseitiger `localFilter`):**
```json
{
  "id": "archaeo_spaetmittelalter",
  "name": "Archäologie Spätmittelalter",
  "url": "https://stp.wien.gv.at/geoserverneuogd/ogdwien/ows",
  "typ": "WFS",
  "featureType": "ARCHAEODATIERUNGOGD",
  "localFilter": {
    "type": "xml",
    "url": "./resources/filters/archaeo_spaetmittelalter.xml",
    "failSafe": "hideAll"
  }
}
```

## Unterstützte Operatoren

### OGC-XML-Operatoren
- **Logisch (beliebig verschachtelbar):** `And`, `Or`, `Not`
- **Vergleich:** `PropertyIsEqualTo` (`matchCase`), `PropertyIsNotEqualTo` (`matchCase`), `PropertyIsLessThan`, `PropertyIsLessThanOrEqualTo`, `PropertyIsGreaterThan`, `PropertyIsGreaterThanOrEqualTo`, `PropertyIsBetween` (`LowerBoundary`, `UpperBoundary`), `PropertyIsNull`, `PropertyIsLike` (`wildCard`, `singleChar`, `escapeChar`, `matchCase`)
- **Attributnamen:** `PropertyName` (1.1.0) und `ValueReference` (2.0), inkl. Fallback auf lokale Namen ohne Namespace-Präfix (z. B. `ogdwien:GROBDATIERUNG` -> `GROBDATIERUNG`).

### JSON-Operatoren
- **Logisch:** `AND`, `OR`, `NOT`
- **Vergleich:** `eq`, `neq`, `lt`, `lte`, `gt`, `gte`, `between` (`lower`/`upper`), `isNull`, `like`, `in` (`values`)

## Bekannte Einschränkungen & Nicht-Ziele

- **Kein Zugriffsschutz / keine Datensicherheit:** Die Filterung erfolgt ausschließlich im Browser auf bereits übertragenen Daten. Sensible Daten dürfen nicht über `localFilter` geschützt werden.
- **Keine Umgehung serverseitiger Feature-Limits:** Liefert ein WFS serverseitig z. B. maximal 1.000 Objekte aus, filtert das AddOn nur innerhalb dieser geladenen Teilmenge.
- **Keine WMS-Layer:** Raster-Layer enthalten keine clientseitig filterbaren Vektor-Features.
- **Keine eigene UI:** Das AddOn arbeitet unsichtbar im Hintergrund als Konfigurations-AddOn.
