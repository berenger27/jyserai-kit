# jyserai-kit

Cadres photo d'affiche d'événement **« J'y serai »**, dans le navigateur.

L'organisateur fournit un design d'affiche avec une zone photo vide et transparente. Chaque invité insère sa photo dans la zone, zoome et déplace pour la cadrer, puis télécharge l'image finale à partager. **100 % côté client** : les photos ne quittent jamais l'appareil, aucun serveur, aucun envoi, zéro dépendance.

C'est la couche « J'y serai » qui tourne en production derrière [UBINI](https://ubini.click), plateforme de vote de concours et de billetterie en Afrique, extraite et nettoyée.

[English version](README.md)

## Installation

```bash
npm install jyserai-kit
```

Ou directement depuis un CDN dans le navigateur :

```html
<script type="module">
  import { createJySerai, attachGestures } from "https://cdn.jsdelivr.net/npm/jyserai-kit@0.1.0/src/index.js";
</script>
```

## Démarrage rapide

Ton design est un PNG (ou toute image) dont la zone photo est **transparente**. Le kit dessine la photo de l'invité, découpée à la forme de la zone, puis le design **par-dessus** : la fenêtre transparente laisse voir la photo.

```js
import { createJySerai, attachGestures } from "jyserai-kit";

const canvas = document.querySelector("#affiche");

const kit = createJySerai({
  design: "/affiche.png", // URL, File/Blob, HTMLImageElement ou ImageBitmap
  photoZone: {
    x: 0.1, y: 0.3,        // coordonnées relatives (0–1)
    width: 0.8, height: 0.45,
    shape: "rounded",       // "rect" | "circle" | "rounded"
    radius: 0.06,           // relatif au plus petit côté de la zone
  },
  // width / height : taille de sortie en px, par défaut la taille naturelle du design
});

kit.onChange(() => kit.render(canvas)); // redessiner à chaque zoom / déplacement
attachGestures(canvas, kit);            // glisser + pincement (+ molette)
await kit.ready();
await kit.render(canvas);

inputPhoto.addEventListener("change", (e) => kit.setPhoto(e.target.files[0]));
boutonTelecharger.addEventListener("click", () => kit.download("jy-serai.png"));
```

Une démo complète et autonome (design généré en canvas, glisser/pincement, téléchargement) se trouve dans [`examples/index.html`](examples/index.html) — sers le dossier en HTTP, ex. `npx serve .`

## API

### `createJySerai(options)`

| Option | Type | Défaut | Notes |
| --- | --- | --- | --- |
| `design` | `string \| Blob \| HTMLImageElement \| ImageBitmap` | — | Affiche avec zone photo transparente. Obligatoire. |
| `photoZone` | `{ x, y, width, height, shape?, radius? }` | — | Obligatoire. Coordonnées relatives 0–1 si `width` et `height` sont tous deux `<= 1`, pixels sinon. `shape` : `"rect"` (défaut), `"circle"`, `"rounded"`. `radius` : relatif au plus petit côté de la zone si `<= 1`, pixels sinon. |
| `width` / `height` | `number` | taille naturelle du design | Taille de sortie en px. Un côté omis suit le ratio du design. |
| `background` | `string \| null` | `"#ffffff"` | Fond derrière tout. `null` garde la transparence. |
| `maxZoom` | `number` | `4` | Zoom `1` = la photo couvre exactement la zone. |
| `crossOrigin` | `string \| null` | `"anonymous"` | Pour les sources URL. Voir CORS ci-dessous. |

### Méthodes du kit

- `await kit.ready()` — design chargé, taille de sortie connue.
- `await kit.setPhoto(source)` — File/Blob, URL, `HTMLImageElement` ou `ImageBitmap`. Réinitialise zoom et position. L'orientation EXIF des photos de téléphone est respectée quand le navigateur le permet.
- `kit.setZoom(scale)` / `kit.zoomBy(factor)` — zoom borné à `[1, maxZoom]`, centre de la zone gardé cadré.
- `kit.move(dx, dy)` — déplacer de dx/dy pixels de sortie. **Borné** : la photo couvre toujours toute la zone, jamais de trou.
- `kit.setOffset({x, y} | null)` — position directe (coin haut-gauche de la photo par rapport à la zone), bornée. `null` = centré.
- `kit.reset()` — zoom 1, centré.
- `kit.getState()` — `{ ready, width, height, hasPhoto, zoom, maxZoom, offset, photoZone, photoRect }` (en pixels).
- `kit.onChange(cb)` — s'abonner aux changements photo/zoom/déplacement ; renvoie une fonction de désabonnement.
- `await kit.render(canvas?)` — dessiner dans ton canvas (sa taille est réglée sur la taille de sortie ; adapte l'affichage en CSS) ou en obtenir un nouveau.
- `await kit.toBlob({ type, quality })` / `await kit.toDataURL({ type, quality })` — PNG par défaut.
- `await kit.download(filename?)` — déclencher le téléchargement, `"jy-serai.png"` par défaut.
- `kit.destroy()` — libérer les URLs d'objets et les écouteurs.

### `attachGestures(canvas, kit, { wheel = true })`

Glisser pour déplacer, pincement pour zoomer, via Pointer Events ; les coordonnées sont converties des pixels CSS vers les pixels de sortie, le canvas peut donc s'afficher à n'importe quelle taille. Renvoie une fonction `detach()` qui retire tous les écouteurs et restaure `touch-action`.

### Helpers purs

Exportés pour les tests et les interfaces sur mesure, sans DOM : `computeCover`, `clampOffset`, `clampZoom`, `resolvePhotoZone`, `photoRect`.

### Erreurs

Les échecs lèvent `JySeraiError` avec un `code` stable : `INVALID_OPTIONS`, `INVALID_ZONE`, `INVALID_SOURCE`, `DESIGN_LOAD_FAILED`, `PHOTO_LOAD_FAILED`, `DESIGN_NOT_READY`, `TAINTED_CANVAS`, `EXPORT_FAILED`, `UNSUPPORTED_ENVIRONMENT`, `DESTROYED`.

## CORS — à lire avant de publier

Si le design (ou une photo en URL) vient d'une **autre origine**, ce serveur doit envoyer des en-têtes `Access-Control-Allow-Origin`. Sans eux, l'image s'affiche mais le canvas est *contaminé* (tainted) et `download()` / `toBlob()` / `toDataURL()` sont bloqués par le navigateur (`TAINTED_CANVAS`). Les fichiers même origine et les sources `File`/`Blob` (le parcours normal de la photo invité) ne sont jamais concernés.

## Préparer un design

Exporte ton affiche en PNG avec la fenêtre photo laissée transparente, et note la position de la fenêtre en fractions de la taille de l'affiche — par exemple une fenêtre à 10 % de la gauche et 30 % du haut, large de 80 % et haute de 45 %, donne `{ x: 0.1, y: 0.3, width: 0.8, height: 0.45 }`. Une affiche 1080×1350 (4:5) marche bien pour le partage social.

## Navigateurs

Tout navigateur moderne avec Canvas 2D et Pointer Events. Types TypeScript inclus. Les helpers de géométrie purs tournent aussi sous Node 18+ (c'est ainsi qu'ils sont testés).

## Licence

MIT © [Bérenger ZOCLI](https://ubini.click)
