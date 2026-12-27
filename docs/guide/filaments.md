---
title: Filaments
description: Maintain filament identity, spool pricing, usable weight, derived cost per gram, and availability.
---

# Filaments

Filaments at `/filaments` provide material identity and cost per usable gram.

![Filaments page with material metadata and cost per gram](/screenshots/filaments.jpg)

## Fields and derived rate

| Field              | Requirement                 | Use                                                         |
| ------------------ | --------------------------- | ----------------------------------------------------------- |
| **Name**           | Derived                     | Read-only summary of manufacturer, material, and color name |
| **Manufacturer**   | Required                    | Shared manufacturer selected from a list                    |
| **Material**       | Required                    | Material family such as PLA, PETG, or ABS                   |
| **Color name**     | Required                    | Searchable descriptive value                                |
| **Color hex code** | Required, `#RRGGBB`         | Color avatar in filament selectors                          |
| **Purchase price** | Required, zero or greater   | Full spool cost                                             |
| **Net weight (g)** | Required, greater than zero | Usable material in the spool                                |
| **Note**           | Optional                    | Batch, storage, or purchasing context                       |

The form and table calculate **Cost per gram** as `purchase price / net weight`. Print cost multiplies this value by
the **Used weight (g)** entered for each selected filament. A draft may use multiple unique filaments.

Manage available choices in the shared [manufacturer inventory](/guide/manufacturers). The form displays the
filament name as a read-only summary derived from the selected manufacturer, material, and color name.

Use the standard search, create, edit, archive, restore, and safe-delete actions. Archived filament remains visible
in historical usages but is not available for a new calculation.

## Scan a barcode

Select **Scan barcode** on the filaments page and take a photo of the product barcode on the box, or type its number.
On a phone or tablet, **Open camera** starts the rear camera directly. Signing in to a production deployment from a phone requires HTTPS, for example through a TLS reverse proxy.
The photo is read in the browser and is not uploaded or stored.

![Barcode dialog with a recognized filament box and its suggested filament](/screenshots/filament-barcode.jpg)

| Filaments on a phone                                                                        | Barcode scan with the phone camera                                                                                     |
| ------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| ![Filaments page on a phone with the Scan barcode button](/screenshots/filaments-phone.jpg) | ![Barcode dialog on a phone with the Open camera button and a recognized box](/screenshots/filament-barcode-phone.jpg) |

- **Known code:** manufacturer, material, color, and net weight are suggested. Check them and add the purchase price;
  barcodes never contain a price.
- **Unknown code:** fill in the filament once, or assign the code to an existing filament. ezPrint recognizes the box
  the next time.
- **Filament already in your inventory:** with spool management enabled, add another spool directly.

Only standardized product numbers (EAN, UPC, or GTIN) with a valid check digit are accepted. Batch and shipping codes
differ from box to box, so they are ignored. If a photo is not recognized, move closer, avoid blur, or type the number
printed below the bars.

Suggestions come from the community-maintained [Open Filament Database](https://openfilamentdatabase.org). ezPrint
downloads its complete list when you look up a code and refreshes it at most once a day, so there is nothing to
maintain. Codes are looked up in that local copy, are never sent to the database, and stay available during an outage.
Coverage varies by brand, and entries can be missing or wrong.
