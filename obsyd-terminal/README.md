# Obsyd Terminal : trading de tous les tokens Montra sur Elysium

Terminal de trading type Axiom, dans le style Obsyd. Aucune donnée simulée :
- **les données** (tokens, prix, trades, bougies, holders, positions) viennent de l'API publique de Montra ;
- **les trades** passent par le routeur officiel de Montra (`LaunchRouter`), directement dans le pool du token.

## Pages

| Page | Contenu |
|---|---|
| `/` Pulse | 3 colonnes en direct : Nouveaux, Bientôt gradués, Gradués. Filtres (recherche, MC min, holders min), pause au survol, bouton ⚡ achat rapide sur chaque token. |
| `/markets` | Tableau complet trié par tendance, volume, market cap ou nouveauté, avec achat rapide. |
| `/t/:adresse` | Chart en bougies (1m → 1j, market cap ou prix), trades en direct, top holders (top 10 %, part du créateur), panneau achat/vente, ta position et ton PnL, vente rapide 25/50/100 %. |
| `/track` | Suivi de wallets : chaque trade des adresses suivies apparaît en direct, avec un son et un bouton pour copier l'achat. |
| `/portfolio` | Valeur totale, positions avec vente rapide, historique de tes trades. |
| `/wallet` | Import par clé privée (chiffrée dans le navigateur), création, envoi, réception (QR), export de clé. |

En haut à droite, **⚡ Achat rapide** règle le montant en HYPE utilisé par tous les boutons ⚡.
Avec le wallet Obsyd (clé importée), les trades partent **sans pop-up** : c'est ce qui rend l'achat en un clic instantané.
Avec MetaMask ou Rabby, l'extension demande une confirmation à chaque trade.

## Sécurité du trading

Avant chaque trade, le terminal vérifie sur la chaîne que :
1. le registre officiel Montra (`0xF1E2…2aa7`) désigne bien le routeur attendu (`0xc6E9…A157`). Sinon, le trading est bloqué ;
2. le hook du token fait partie de ceux listés par le registre ;
3. le pool contient bien ce token.

Chaque trade a un minimum garanti (slippage réglable) et expire au bout de 5 minutes.
Le frais d'achat actuel est affiché. Pendant les premières minutes d'un lancement, Montra applique une taxe anti-sniper : au-delà de 5 %, le terminal demande confirmation.
La première vente d'un token demande une autorisation (illimitée) du routeur Montra.

## Lancer en local

```bash
npm install
cp .env.example .env
npm run dev        # http://localhost:5173 (le relais /api/montra est inclus)
```

## Mettre en ligne sur Vercel

1. Mets ce dossier sur GitHub.
2. Importe-le dans Vercel. Si le dossier n'est pas à la racine du repo, règle **Root Directory** sur le bon dossier. Framework : **Vite**.
3. Ajoute les variables de `.env.example` dans Settings > Environment Variables (les valeurs par défaut conviennent).
4. Redéploie. La fonction `api/montra.js` relaie l'API Montra (cache de 2 s, routes de lecture uniquement) ; `vercel.json` gère les routes du site.

## Limites à connaître

- **L'API Montra limite le nombre de requêtes.** Tout passe par ton proxy Vercel, donc tous tes visiteurs partagent la même limite. En cas de dépassement, le terminal se met en pause quelques secondes puis reprend tout seul. Si le trafic grossit, il faudra un petit serveur de cache, ou demander une clé à Montra (ils ont un programme « Builders »).
- **Le flux temps réel** (`/api/stream`) est lu en direct depuis le navigateur. Si Montra le bloque pour les autres sites, le point en haut passe en « Auto » et tout continue en rafraîchissement toutes les 3 à 5 secondes.
- **Les tokens qui ne sont pas en paire HYPE** (KNTQ, MONTRA…) s'achètent depuis leur page, avec la devise de leur paire. Le bouton ⚡ ne s'affiche que pour les paires HYPE.
- **Pas d'ordres limites ni de TP/SL automatiques** : ils demanderaient qu'un serveur garde ta clé.
- **Montra peut changer** son API ou ses contrats. Si le registre désigne un autre routeur, le trading se bloque par sécurité jusqu'à la mise à jour de `VITE_MONTRA_ROUTER`.
