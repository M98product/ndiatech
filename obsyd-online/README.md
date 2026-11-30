# Obsyd — Lock & Burn (obsyd.online)

dApp pour **brûler** et **verrouiller** des tokens sur **Elysium** (chainId 99901) et **HyperEVM** (chainId 999).

## Contenu

| Dossier | Rôle |
|---|---|
| `dist/index.html` | Le site complet en un seul fichier, prêt à mettre en ligne |
| `src/` | Code source du front (`app.js`, `index.html`) |
| `contracts/ObsydLocker.sol` | Contrat lock + burn (immuable, sans admin, sans frais) |
| `build/ObsydLocker.json` | ABI + bytecode compilés |
| `scripts/` | compile, build, tests |

## Mise en ligne en 3 étapes

1. **Déployer le site** : pousse le repo sur GitHub et importe-le dans Vercel (le `vercel.json` règle tout), puis branche le domaine `obsyd.online`.
2. **Déployer le contrat** : ouvre `https://obsyd.online/#/deploy`, connecte ton wallet sur Elysium (il faut un peu de HYPE pour le gas), clique « Déployer ObsydLocker ». Refais la même chose sur HyperEVM si tu veux les deux réseaux.
3. **Rendre l'adresse publique** : copie l'adresse affichée dans `src/app.js` → `CONFIG.lockers`, puis :
   ```bash
   npm install
   node scripts/build.js   # régénère dist/index.html
   ```
   et remets `dist/index.html` en ligne. Sans cette étape, seul ton navigateur connaît l'adresse du contrat.

> Conseil : vérifie le contrat sur l'explorer Elysium (Verify contract → Solidity 0.8.24, optimizer 200 runs, viaIR, evmVersion paris) pour que les utilisateurs puissent lire le code.

## Fonctions

- **Burn** : HYPE natif (transfert vers `0x…dEaD`) ou n'importe quel ERC-20 (via `ObsydLocker.burn()`, comptabilisé dans les stats). Case de confirmation obligatoire.
- **Lock** : montant + **durée du lock** (raccourcis 1 J → 2 ans, durée exacte en minutes/heures/jours/semaines/mois/ans, ou date précise) + libellé. Compte à rebours en direct. Approve automatique si nécessaire.
- **Mes locks** : compte à rebours J/H/M/S, durée totale, barre de progression, retrait après échéance, prolongation, transfert du lock vers un autre wallet.
- **Explorer** : locks récents, recherche par token (verrouillé, brûlé, % du supply), lien partageable `#/explorer/0xTOKEN`.
- **Coffre** (accueil) : HYPE brûlé, locks actifs, prochain déverrouillage, ton coffre.
- **Wallets** : détection automatique EIP-6963 (Rabby, MetaMask, OKX, Phantom EVM, Coinbase…), ajout/switch du réseau Elysium automatique, reconnexion au rechargement.

## Tests

```bash
npm install
node scripts/compile.js
node scripts/test.js         # tests du contrat (chaîne locale)
```
Le front a été testé de bout en bout (connexion, déploiement, burn natif + ERC-20, lock, retrait, explorer, stats) sur une chaîne locale avec `?dev=1`.
