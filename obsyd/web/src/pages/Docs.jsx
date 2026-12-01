import { LAUNCHPAD, CHAIN_ID, RPC_URL } from "../config.js";

export default function Docs() {
  return (
    <div className="wrap" style={{ maxWidth: 780 }}>
      <div className="page-head">
        <h1>Comment marche <em className="display">Obsyd</em></h1>
        <p>Un launchpad sur Elysium, sans courbe à migrer : chaque token trade dans son propre pool dès son premier bloc.</p>
      </div>

      <h2 className="display" style={{ fontSize: 30 }}>Lancer un token</h2>
      <p className="muted">
        Une seule transaction crée le token (supply fixe de 1 milliard, aucun mint possible, aucune taxe, aucun owner)
        et dépose toute la supply dans son pool. Le pool démarre avec une réserve HYPE virtuelle qui fixe le prix de départ.
        Tu peux acheter en premier dans la même transaction.
      </p>

      <h2 className="display" style={{ fontSize: 30 }}>Trader</h2>
      <p className="muted">
        Le pool est un AMM à produit constant (x · y = k). Acheter fait monter le prix, vendre le fait baisser.
        Chaque trade fixe un minimum garanti (slippage) et une échéance : si le prix bouge trop, la transaction échoue
        au lieu de te donner moins. Vendre ne demande aucune approbation préalable.
      </p>

      <h2 className="display" style={{ fontSize: 30 }} id="frais">Les frais</h2>
      <p className="muted">
        Un seul frais par trade, prélevé en HYPE. Une part revient au créateur du token (à réclamer depuis le Portfolio
        ou la page du token), le reste au trésor du protocole. Le contrat plafonne ce frais à 3 % : personne ne peut le monter au-delà.
      </p>

      <h2 className="display" style={{ fontSize: 30 }} id="securite">Sécurité</h2>
      <ul className="muted">
        <li>La liquidité est verrouillée : aucune fonction du contrat ne permet de retirer les réserves d'un pool, ni au créateur, ni à l'owner.</li>
        <li>Obsyd ne détient jamais tes fonds : tes tokens et tes HYPE restent dans ton wallet.</li>
        <li>Le wallet Obsyd chiffre ta clé privée dans ton navigateur (PBKDF2 + AES-GCM). Elle n'est jamais envoyée à un serveur. Sauvegarde-la ailleurs : si tu oublies ton mot de passe ou vides ton navigateur, seule ta clé permet de récupérer le wallet.</li>
        <li>Toutes les données du site (marchés, trades, holders) sont lues directement sur la blockchain.</li>
      </ul>

      <h2 className="display" style={{ fontSize: 30 }} id="contrats">Contrats</h2>
      <div className="card card-pad">
        <div className="kv"><span className="k">ObsydLaunchpad</span><span className="mono" style={{ wordBreak: "break-all" }}>{LAUNCHPAD}</span></div>
        <div className="kv"><span className="k">Réseau</span><span className="mono">Elysium · chain ID {CHAIN_ID}</span></div>
        <div className="kv"><span className="k">RPC</span><span className="mono">{RPC_URL}</span></div>
      </div>
      <p className="dim" style={{ fontSize: 12, marginTop: 24 }}>
        Trader des memecoins est très risqué : la plupart perdent l'essentiel de leur valeur. N'engage que ce que tu peux perdre.
      </p>
    </div>
  );
}
