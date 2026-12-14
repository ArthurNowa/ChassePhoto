/** Pure score functions. Source of truth: accepted submissions and votes. */
export function calculateScores({subjects, submissions, votes, members, contest}) {
  const bonusPoints = Math.max(0, Number(contest?.vote_bonus_points ?? 2));
  const eligible = submissions.filter(s => s.status === 'accepted');
  const validIds = new Set(eligible.map(s => s.id));
  const cleanVotes = votes.filter(v => validIds.has(v.submission_id));
  const counts = new Map();
  for (const v of cleanVotes) counts.set(v.submission_id, (counts.get(v.submission_id) || 0) + 1);
  const bonuses = new Map();
  for (const subject of subjects) {
    const group = eligible.filter(s => s.subject_id === subject.id);
    if (new Set(group.map(s => s.user_id)).size < 2) continue;
    const best = Math.max(0, ...group.map(s => counts.get(s.id) || 0));
    if (!best) continue;
    const winners = group.filter(s => counts.get(s.id) === best);
    // Pas de bonus en cas d'égalité, jusqu'à départage explicite.
    if (winners.length === 1) bonuses.set(winners[0].id, bonusPoints);
  }
  return members.map(member => {
    const own = eligible.filter(s => s.user_id === member.user_id);
    const found = new Set(own.map(s => s.subject_id));
    const base = subjects.reduce((n, s) => n + (found.has(s.id) ? s.points : 0), 0);
    const bonus = own.reduce((n, s) => n + (bonuses.get(s.id) || 0), 0);
    return {...member, found: found.size, base, bonus, score: base + bonus};
  }).sort((a,b) => b.score-a.score || a.nickname.localeCompare(b.nickname));
}
export function votesFor(submissionId,votes){return votes.filter(v=>v.submission_id===submissionId).length;}
