/** Pure score functions. Source of truth: accepted submissions and votes. */
export function calculateScores({subjects, submissions, votes, members, contest}) {
  const finalized = contest?.status === 'closed';
  const bonusPoints = finalized ? Math.max(0, Number(contest?.vote_bonus_points ?? 2)) : 0;
  const tieBonusPoints = finalized ? Math.max(0, Number(contest?.vote_tie_bonus_points ?? 0)) : 0;
  const eligible = submissions.filter(s => s.status === 'accepted');
  const validIds = new Set(eligible.map(s => s.id));
  const cleanVotes = votes.filter(v => validIds.has(v.submission_id));
  const counts = new Map();
  for (const v of cleanVotes) counts.set(v.submission_id, (counts.get(v.submission_id) || 0) + 1);
  const bonuses = new Map();
  for (const subject of subjects) {
    const group = eligible.filter(s => s.subject_id === subject.id);
    // La sélection manuelle de l'admin prime sur les votes. Le joueur doit
    // encore avoir au moins une photo acceptée à la clôture.
    if (subject.bonus_winner_user_id) {
      const winner = group.find(s => s.user_id === subject.bonus_winner_user_id);
      if (winner && finalized) bonuses.set(winner.id, subject.bonus_override_points == null ? bonusPoints : Number(subject.bonus_override_points));
      continue;
    }
    if (new Set(group.map(s => s.user_id)).size < 2) continue;
    const best = Math.max(0, ...group.map(s => counts.get(s.id) || 0));
    if (!best) continue;
    const winners = group.filter(s => counts.get(s.id) === best);
    // Si plusieurs photos sont premières à égalité, leurs auteurs reçoivent le bonus d'égalité.
    // Un sujet ne doit rapporter qu'un seul bonus par joueur, même s'il a plusieurs photos ex aequo.
    const awarded = winners.length === 1 ? (subject.bonus_override_points == null ? bonusPoints : Number(subject.bonus_override_points)) : tieBonusPoints;
    for (const winner of winners) bonuses.set(winner.id, awarded);
  }
  return members.map(member => {
    const own = eligible.filter(s => s.user_id === member.user_id);
    const found = new Set(own.map(s => s.subject_id));
    const base = subjects.reduce((n, s) => n + (found.has(s.id) ? s.points : 0), 0);
    // Maximum un bonus par sujet, y compris si plusieurs clichés d'un joueur sont à égalité.
    const bonusBySubject = new Map();
    for (const s of own) bonusBySubject.set(s.subject_id, Math.max(bonusBySubject.get(s.subject_id) || 0, bonuses.get(s.id) || 0));
    const bonus = [...bonusBySubject.values()].reduce((sum, n) => sum + n, 0);
    return {...member, found: found.size, base, bonus, score: base + bonus};
  }).sort((a,b) => b.score-a.score || a.nickname.localeCompare(b.nickname));
}
export function votesFor(submissionId,votes){return votes.filter(v=>v.submission_id===submissionId).length;}
