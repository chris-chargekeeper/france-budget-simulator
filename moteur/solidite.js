/* Solidité du budget annoncé, de quipaie2027.fr : un repère sur ce qui, dans un budget annoncé,
 * se vérifie, et non un jugement sur ses choix. Les mêmes règles, les mêmes seuils pour tous.
 *
 * Trois critères, notés de 1 à 4 :
 *   - détail : la part du total annoncé rattachée à des mesures précises ;
 *   - écart : sur les mesures que le parti chiffre lui-même, l'écart entre son chiffre et les
 *     chiffrages indépendants, en % des montants qu'il chiffre ; moins de 5 Md€ chiffrés, rien
 *     ne se confronte et la note est la plus basse ;
 *   - ampleur : ce que le budget annoncé déplace en 2032, en % du PIB (le plus grand du total
 *     annoncé et des mesures chiffrées) ; au-delà de quelques points, aucun précédent récent
 *     et des effets mal connus.
 * Niveau : moyenne des trois notes (3 et plus : solide ; 2 et plus : fragile ; sinon très fragile).
 * Un candidat qui n'a annoncé aucun total n'offre rien à vérifier : il est classé très fragile.
 * La faisabilité juridique et politique n'entre pas dans le calcul.
 *
 * Inséré tel quel dans la page avec le moteur de projection ; moteur/resultats.js l'utilise aussi.
 */
(function (racine) {
  'use strict';

  const assiseLignes = a => (a.dediees || []).concat(a.partielles || []);
  const assiseTotal = a => (a && a.complet) ? assiseLignes(a).reduce((s, l) => s + l.v, 0) : null;
  const assisePlafond = a => (a && a.role === 'perimetre') ? assiseTotal(a) : null;

  /** Le total annoncé confronté aux postes chiffrés, aux bornes publiées et aux crédits du budget. */
  function auditer(p, M, ASSISES) {
    const rev = p.annonce.revendique, postes = [];
    for (const id in p.set) {
      const e = p.set[id], m = M[id];
      if (!m || (m.g !== 'dep-' && m.g !== 'rec+')) continue;   /* le total revendiqué ne porte que sur le redressement */
      const chiffre = rev != null ? e.annonce : m[e.sim || 'mid'];
      if (chiffre == null) continue;
      const a = ASSISES[id] || null, pl = assisePlafond(a), tot = assiseTotal(a);
      const plafond = pl == null ? m.hi : Math.max(m.hi, pl);
      postes.push({id, m, a, annonce: chiffre, plafond, assise: tot,
                   borne: pl != null && pl > m.hi ? 'budget' : 'chiffrages',
                   delta: Math.max(0, chiffre - plafond)});
    }
    postes.sort((x, y) => y.delta - x.delta || y.annonce - x.annonce);
    /* Postes que le parti a chiffrés mais que le catalogue n'a pas : ils sont détaillés,
       donc pas « jamais détaillés », mais le simulateur ne peut pas les confronter. */
    const hc = (p.annonce.horsCatalogue && p.annonce.horsCatalogue.v) || 0;
    const chiffre = postes.reduce((s, x) => s + x.annonce, 0);
    const horsPlafond = postes.reduce((s, x) => s + x.delta, 0);
    const nonDetaille = rev == null ? 0 : Math.max(0, rev - chiffre - hc);
    return {rev, cote: p.annonce.cote, postes, chiffre, horsPlafond, horsCatalogue: hc,
            nonAnnuel: p.annonce.nonAnnuel || null,
            nonDetaille,
            excedent: rev == null ? 0 : Math.max(0, chiffre + hc - rev),
            tenu: chiffre - horsPlafond,
            trou: horsPlafond + nonDetaille};
  }

  const SEUILS = {
    detail:  [75, 50, 25],      /* % du total rattaché à des mesures : 4 au-dessus du premier seuil */
    ecart:   [10, 25, 50],      /* % d'écart sur les montants chiffrés par le parti : 4 en dessous du premier */
    ampleur: [2, 3, 4.5],       /* % du PIB déplacés en 2032 : 4 en dessous du premier */
  };
  const NIVEAUX = {solide: 'Solide', fragile: 'Fragile', tresFragile: 'Très fragile'};
  const audessus = (v, s) => v >= s[0] ? 4 : v >= s[1] ? 3 : v >= s[2] ? 2 : 1;
  const endessous = (v, s) => v <= s[0] ? 4 : v <= s[1] ? 3 : v <= s[2] ? 2 : 1;

  const MIN_CHIFFRE = 5;   /* Md€ : en dessous, le parti ne chiffre presque rien lui-même */

  /**
   * audit : auditer(p, …) ;
   * chiffreParti : somme, en Md€, des montants que le parti donne pour ses mesures (en valeur absolue) ;
   * ecartMd : écart en Md€, en 2032, entre l'effet de ces mesures à ses chiffres et aux chiffrages indépendants ;
   * ampleur : % du PIB déplacés en 2032 par le budget annoncé.
   */
  function solidite(audit, chiffreParti, ecartMd, ampleur, ampleurDuTotal) {
    const sansTotal = audit.rev == null;
    const part = sansTotal ? 0 : Math.min(100, Math.max(0, (audit.rev - audit.nonDetaille) / audit.rev * 100));
    const peu = chiffreParti < MIN_CHIFFRE;
    const ecart = peu ? null : Math.abs(ecartMd) / chiffreParti * 100;
    const criteres = [
      {id: 'detail', lab: 'Détail du total annoncé', note: sansTotal ? 1 : audessus(part, SEUILS.detail),
       valeur: sansTotal ? null : Math.round(part)},
      {id: 'ecart', lab: 'Écart aux chiffrages indépendants', note: sansTotal || peu ? 1 : endessous(ecart, SEUILS.ecart),
       valeur: sansTotal || peu ? null : Math.round(ecart), chiffre: Math.round(chiffreParti * 10) / 10},
      {id: 'ampleur', lab: 'Ampleur du changement', note: endessous(ampleur, SEUILS.ampleur),
       valeur: Math.round(ampleur * 10) / 10, duTotal: !!ampleurDuTotal},
    ];
    const moy = criteres.reduce((s, c) => s + c.note, 0) / criteres.length;
    const niveau = sansTotal ? 'tresFragile' : moy >= 3 ? 'solide' : moy >= 2 ? 'fragile' : 'tresFragile';
    return {niveau, lab: NIVEAUX[niveau], moyenne: Math.round(moy * 10) / 10, sansTotal, criteres};
  }

  /**
   * Le calcul complet pour un parti, avec le moteur de la page : M (mesures par id), ASSISES,
   * amountAt(m, v, annee, P, actives) et run(P, actives), aux hypothèses P.
   */
  function evaluer(p, M, ASSISES, amountAt, run, P) {
    const ameliore = m => m.g === 'dep-' || m.g === 'rec+';
    const aR = {}, aP = {};
    let chiffre = 0;
    for (const id in p.set) {
      const e = p.set[id], m = M[id]; if (!m) continue;
      aR[id] = m[e.sim || 'mid'];
      aP[id] = e.annonce != null ? e.annonce : aR[id];
      if (e.annonce != null) chiffre += Math.abs(e.annonce);
    }
    let reel = 0, promis = 0, deplace = 0;
    for (const id in aR) {
      const m = M[id], sg = ameliore(m) ? 1 : -1, x = amountAt(m, aP[id], 2032, P, aP);
      reel += sg * amountAt(m, aR[id], 2032, P, aR);
      promis += sg * x; deplace += x;
    }
    const pib = run(P, {}).at(-1).pib, rev = p.annonce.revendique;
    const total = rev != null && !p.annonce.nonAnnuel ? rev : 0;   /* un total pluriannuel ne se compare pas */
    return solidite(auditer(p, M, ASSISES), chiffre, promis - reel, Math.max(deplace, total) / pib * 100, total > deplace);
  }

  const api = {auditer, solidite, evaluer, MIN_CHIFFRE, assiseLignes, assiseTotal, assisePlafond, SEUILS, NIVEAUX};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else racine.Solidite = api;
})(typeof window !== 'undefined' ? window : globalThis);
