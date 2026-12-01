# Obsyd — launchpad sur Elysium

Launchpad complet : contrats Solidity + site web. Aucune donnée simulée — tout est lu et écrit sur la blockchain.

```
obsyd/
├── contracts/   Smart contracts (ObsydLaunchpad + ObsydToken), tests, script de déploiement
└── web/         Site (Vite + React + viem), déployable sur Vercel
```

## Comment ça marche

- **Lancer un token** = 1 transaction. Le contrat crée un ERC-20 (supply fixe 1 milliard, pas de mint, pas de taxe, pas d'owner) et dépose toute la supply dans son pool.
- **Le pool** est un AMM x·y=k intégré au contrat, avec une réserve HYPE virtuelle de départ (100 HYPE par défaut → market cap de départ = 100 HYPE). Pas de courbe à migrer : le token trade dans son pool dès le premier bloc.
- **Liquidité verrouillée** : aucune fonction ne permet de retirer les réserves d'un pool, ni au créateur ni à toi (owner).
- **Frais** : 1 % par trade en HYPE (modifiable, plafonné à 3 % dans le code), 50 % au créateur du token, 50 % à ton trésor.
- **Vente sans "approve"** : le token autorise nativement le launchpad, une seule signature pour vendre.
- **Wallet Obsyd** : import par clé privée ou création, chiffré dans le navigateur (PBKDF2 310k + AES-GCM). La clé n'est jamais envoyée à un serveur. Envoyer / recevoir HYPE et tokens, QR code, export de la clé avec mot de passe. Les extensions (MetaMask, Rabby…) marchent aussi.

## 1. Déployer le contrat sur Elysium

Il te faut Node 20+ et un wallet de déploiement avec un peu de HYPE sur Elysium.

```bash
cd contracts
npm install
npm run compile
npm test            # dans un autre terminal d'abord : npm run node

DEPLOYER_PRIVATE_KEY=0xTA_CLE TREASURY=0xTON_ADRESSE_TRESOR npm run deploy
```

Options : `VIRTUAL_HYPE=100`, `FEE_BPS=100` (1 %), `CREATOR_BPS=5000` (50 %), `CREATION_FEE=0`, `RPC_URL=...`.

⚠️ Utilise un wallet de déploiement dédié. Ne mets jamais ta clé dans un fichier commité.

Le script affiche les 4 lignes à copier dans `web/.env`.

## 2. Lancer le site

```bash
cd web
cp .env.example .env      # puis colle VITE_LAUNCHPAD et VITE_DEPLOY_BLOCK
npm install
npm run dev               # http://localhost:5173
```

### Mettre en ligne sur Vercel

1. Pousse le dossier `web/` sur GitHub, importe-le dans Vercel (framework : Vite).
2. Ajoute les variables `VITE_*` de ton `.env` dans Vercel > Settings > Environment Variables.
3. Optionnel, pour l'upload d'images : crée un compte Pinata, génère un JWT et ajoute `PINATA_JWT`. Sans ça, le formulaire de lancement accepte un lien d'image (https:// ou ipfs://).
4. Branche ton domaine `obsyd.online`.

## Pages

| Page | Contenu |
|---|---|
| `/` Explorer | Stats de la plateforme, tendances, tableau des marchés (Top / Nouveaux / Plus actifs / En hausse), en mouvement, trades en direct, graphique des market caps |
| `/launch` | Formulaire de lancement + achat initial |
| `/t/:adresse` | Chart en bougies (market cap ou prix, USD ou HYPE), achat/vente, trades, holders, infos, réclamation des frais créateur |
| `/swap` | Échange HYPE ⇄ n'importe quel token Obsyd |
| `/portfolio` | Valeur totale, positions, tokens créés, frais à réclamer |
| `/wallet` | Import clé privée, création, envoyer, recevoir (QR), export de clé |
| `/fees` | Paramètres du contrat, volume total, versement des frais au trésor |
| `/docs` | Explications, sécurité, adresses |

Le prix HYPE/USD vient de l'API publique Hyperliquid. Si elle ne répond pas, tout s'affiche en HYPE.

## Avant d'ouvrir au public

- Fais auditer `ObsydLaunchpad.sol` : il détiendra l'argent des utilisateurs.
- Teste d'abord sur le testnet Elysium (chain ID 99801).
- L'indexation se fait dans le navigateur (eth_getLogs). Ça suffit pour démarrer ; au-delà de quelques milliers de tokens, ajoute un indexeur serveur.
- Renseigne-toi sur le cadre légal applicable à une plateforme de lancement de tokens dans ton pays.
