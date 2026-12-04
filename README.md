# Collecte Ordures — PWA (Flask)

Application mobile (Android + web mobile) de signalement et de suivi de la collecte des ordures.

## Lancer dans VS Code

```bash
python -m venv venv
venv\Scripts\activate          # Windows  (Linux/Mac : source venv/bin/activate)
pip install -r requirements.txt
python app.py
```

Ouvrir http://localhost:5000

## Tester sur ton téléphone
1. PC et téléphone sur le même Wi-Fi.
2. Trouver l'IP du PC (`ipconfig`), ouvrir `http://IP_DU_PC:5000` sur le téléphone.
3. Attention : l'installation PWA, le GPS et le service worker exigent **HTTPS** (sauf `localhost`).
   Pour tester sans déployer : `ngrok http 5000` donne une adresse https temporaire.

## Mettre en ligne (HTTPS obligatoire)
Render, Railway ou PythonAnywhere (HTTPS inclus). Commande de production : `gunicorn app:app`
(ajouter `gunicorn` dans requirements.txt).

## Installer sur Android
Ouvrir le site dans Chrome → menu ⋮ → « Installer l'application » (ou le bouton dans l'accueil).

## Générer un vrai fichier APK
1. Site déployé en HTTPS.
2. Aller sur https://www.pwabuilder.com, entrer l'URL, choisir « Android » et télécharger le paquet.

## Structure
```
app.py                 serveur Flask + API + base SQLite
templates/             pages HTML
static/manifest.json   identité PWA
static/js/sw.js        service worker (cache hors-ligne)
static/js/app.js       GPS, photo, file d'attente hors-ligne, synchronisation
static/css/style.css   style mobile
static/icons/          icônes 192 et 512
```

## Fonctions
- Signalement : quartier, type de déchet, description, photo, position GPS
- Hors-ligne : le signalement est gardé dans IndexedDB puis envoyé au retour du réseau
- Suivi des signalements (en attente / en cours / collecté)
- Planning de passage par quartier

## À adapter ensuite
- Ajouter une connexion (login) et un espace agent pour changer les statuts
  (la route `POST /api/signalements/<id>/statut` existe déjà).
- Brancher ta base existante (remplacer SQLite par PostgreSQL/MySQL).
