# localWfsFilter

Masterportal AddOn zur clientseitigen Filterung von WFS-/Vektorlayern auf Basis von OGC-XML-Filterdateien oder deklarativen JSON-Filterregeln.

## Aktivierung

1. In `addons/addonsConf.json` registrieren:
   ```json
   {
     "localWfsFilter": {
       "type": "javascript"
     }
   }
   ```
2. In der Portal-`config.js` aktivieren:
   ```js
   addons: ["localWfsFilter"]
   ```
