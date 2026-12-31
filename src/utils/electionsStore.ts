import { loadManagedUsers, logActivity, updateManagedUser } from './adminStore';
import { loadParliamentAvatars, type ParliamentAvatarId } from './parliamentStore';
import { loadParties, normalizeNR } from './partiesStore';
import { mutateAppStateDoc, saveAppStateDoc } from '../services/traditioFirestore';

export interface ElectionSurveyAnswers {
  gender: 'masculino' | 'feminino';
  over30: 'tenho' | 'nao_tenho';
  over5000Silvias: 'tenho' | 'nao_tenho';
  decidedVote: 'ja_decidi' | 'ainda_nao_decidi';
}

export interface ElectionSurveyRecord {
  id: string;
  answers: ElectionSurveyAnswers;
  submittedAt: number;
}

export interface ParliamentVoteBallot {
  id: string;
  voterId: string;
  voterName?: string;
  candidateIds: string[]; // 1 to 2 candidate IDs (partyId::memberId), empty when nullVote is true
  nullVote: boolean;
  surveyAnswers?: ElectionSurveyAnswers;
  savedAt: number;
}

export interface PresidentVoteBallot {
  id: string;
  voterId: string;
  voterName?: string;
  candidateId: string | null;
  nullVote: boolean;
  surveyAnswers?: ElectionSurveyAnswers;
  savedAt: number;
}

export interface DemographicBreakdown {
  masculino: number;
  feminino: number;
  over30Yes: number;
  over30No: number;
  silviasYes: number;
  silviasNo: number;
  decidedYes: number;
  decidedNo: number;
}

export interface CandidateResultEntry {
  id: string;
  memberId: string;
  userId?: string;
  registrationNumber: string;
  fullName: string;
  partyId: string;
  partyAcronym: string;
  partyName: string;
  photoUrl?: string;
  avatarId: ParliamentAvatarId;
  votes: number;
  percent: number;
  breakdown: DemographicBreakdown;
  electedRole?: 'Presidente' | 'Primeiro Ministro' | 'Parlamentar';
}

export interface NullVotesSummary {
  votes: number;
  percent: number;
  breakdown: DemographicBreakdown;
}

export interface VoterAttendanceEntry {
  voterId: string;
  voterName: string;
  savedAt: number;
}

export interface ComputedElectionResults {
  eligibleCitizensCount: number;
  closedByAdmin: boolean;
  president: {
    candidates: CandidateResultEntry[];
    nulls: NullVotesSummary;
    totalVotes: number;
    voters: VoterAttendanceEntry[];
    mathematicallyClosed: boolean;
    isClosed: boolean;
    electedCandidateId: string | null;
  };
  parliament: {
    candidates: CandidateResultEntry[];
    nulls: NullVotesSummary;
    totalVotes: number;
    voters: VoterAttendanceEntry[];
    mathematicallyClosed: boolean;
    isClosed: boolean;
    electedRolesById: Record<string, 'Primeiro Ministro' | 'Parlamentar'>;
  };
}

const SURVEY_STORAGE_KEY = 'traditio_elections_2027_survey_v1';
const PARLIAMENT_VOTES_STORAGE_KEY = 'traditio_elections_2027_parliament_votes_v1';
const PRESIDENT_VOTES_STORAGE_KEY = 'traditio_elections_2027_president_votes_v1';
const ELECTIONS_CLOSED_KEY = 'traditio_elections_2027_closed_v1';

const AVATAR_ORDER: ParliamentAvatarId[] = ['w1', 'm2', 'w3', 'm1', 'w2', 'm3', 'w4', 'm4'];

function emptyBreakdown(): DemographicBreakdown {
  return {
    masculino: 0,
    feminino: 0,
    over30Yes: 0,
    over30No: 0,
    silviasYes: 0,
    silviasNo: 0,
    decidedYes: 0,
    decidedNo: 0,
  };
}

function addSurveyToBreakdown(target: DemographicBreakdown, survey?: ElectionSurveyAnswers) {
  if (!survey) return;
  if (survey.gender === 'masculino') target.masculino += 1;
  else if (survey.gender === 'feminino') target.feminino += 1;

  if (survey.over30 === 'tenho') target.over30Yes += 1;
  else if (survey.over30 === 'nao_tenho') target.over30No += 1;

  if (survey.over5000Silvias === 'tenho') target.silviasYes += 1;
  else if (survey.over5000Silvias === 'nao_tenho') target.silviasNo += 1;

  if (survey.decidedVote === 'ja_decidi') target.decidedYes += 1;
  else if (survey.decidedVote === 'ainda_nao_decidi') target.decidedNo += 1;
}

export function isElectionsClosedByAdmin(): boolean {
  try {
    return window.localStorage.getItem(ELECTIONS_CLOSED_KEY) === 'true';
  } catch {
    return false;
  }
}

function syncElectionsToCloud(): void {
  void saveAppStateDoc('elections', {
    closed: isElectionsClosedByAdmin(),
    surveys: loadElectionSurveys(),
    parliamentVotes: loadParliamentVoteBallots(),
    presidentVotes: loadPresidentVoteBallots(),
  });
}

export function setElectionsClosedByAdmin(closed: boolean): void {
  try {
    window.localStorage.setItem(ELECTIONS_CLOSED_KEY, closed ? 'true' : 'false');
  } catch {
    // Ignore storage errors
  }
  // Only update `closed` so we never overwrite concurrent votes in cloud
  void saveAppStateDoc('elections', { closed });
}

export function loadElectionSurveys(): ElectionSurveyRecord[] {
  try {
    const raw = window.localStorage.getItem(SURVEY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveElectionSurvey(answers: ElectionSurveyAnswers): ElectionSurveyRecord {
  const existing = loadElectionSurveys();
  const record: ElectionSurveyRecord = {
    id: `survey-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    answers,
    submittedAt: Date.now(),
  };
  try {
    window.localStorage.setItem(SURVEY_STORAGE_KEY, JSON.stringify([record, ...existing]));
  } catch {
    // Ignore storage quota errors
  }
  void mutateAppStateDoc('elections', (current) => {
    const cloudSurveys = Array.isArray(current.surveys)
      ? (current.surveys as ElectionSurveyRecord[])
      : [];
    return {
      surveys: [record, ...cloudSurveys.filter((s) => s && s.id !== record.id)],
    };
  });
  return record;
}

export function loadParliamentVoteBallots(): ParliamentVoteBallot[] {
  try {
    const raw = window.localStorage.getItem(PARLIAMENT_VOTES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveParliamentVoteBallot(input: {
  voterId: string;
  voterName?: string;
  candidateIds: string[];
  nullVote: boolean;
  surveyAnswers?: ElectionSurveyAnswers;
}): ParliamentVoteBallot {
  const existing = loadParliamentVoteBallots();
  const filtered = existing.filter((b) => b.voterId !== input.voterId);
  const ballot: ParliamentVoteBallot = {
    id: `ballot-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    voterId: input.voterId,
    voterName: input.voterName || 'Eleitor',
    candidateIds: input.nullVote ? [] : input.candidateIds.slice(0, 2),
    nullVote: input.nullVote,
    surveyAnswers: input.surveyAnswers,
    savedAt: Date.now(),
  };
  try {
    window.localStorage.setItem(
      PARLIAMENT_VOTES_STORAGE_KEY,
      JSON.stringify([ballot, ...filtered]),
    );
  } catch {
    // Ignore storage quota errors
  }
  void mutateAppStateDoc('elections', (current) => {
    const cloudBallots = Array.isArray(current.parliamentVotes)
      ? (current.parliamentVotes as ParliamentVoteBallot[])
      : [];
    return {
      parliamentVotes: [ballot, ...cloudBallots.filter((b) => b && b.voterId !== ballot.voterId)],
    };
  });
  syncElectedRolesFromCurrentResults();
  return ballot;
}

export function loadPresidentVoteBallots(): PresidentVoteBallot[] {
  try {
    const raw = window.localStorage.getItem(PRESIDENT_VOTES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function savePresidentVoteBallot(input: {
  voterId: string;
  voterName?: string;
  candidateId: string | null;
  nullVote: boolean;
  surveyAnswers?: ElectionSurveyAnswers;
}): PresidentVoteBallot {
  const existing = loadPresidentVoteBallots();
  const filtered = existing.filter((b) => b.voterId !== input.voterId);
  const ballot: PresidentVoteBallot = {
    id: `pres-ballot-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    voterId: input.voterId,
    voterName: input.voterName || 'Eleitor',
    candidateId: input.nullVote ? null : input.candidateId,
    nullVote: input.nullVote,
    surveyAnswers: input.surveyAnswers,
    savedAt: Date.now(),
  };
  try {
    window.localStorage.setItem(
      PRESIDENT_VOTES_STORAGE_KEY,
      JSON.stringify([ballot, ...filtered]),
    );
  } catch {
    // Ignore storage quota errors
  }
  void mutateAppStateDoc('elections', (current) => {
    const cloudBallots = Array.isArray(current.presidentVotes)
      ? (current.presidentVotes as PresidentVoteBallot[])
      : [];
    return {
      presidentVotes: [ballot, ...cloudBallots.filter((b) => b && b.voterId !== ballot.voterId)],
    };
  });
  syncElectedRolesFromCurrentResults();
  return ballot;
}

export function hasUserVotedInElections(voterId: string): boolean {
  return (
    loadPresidentVoteBallots().some((b) => b.voterId === voterId) ||
    loadParliamentVoteBallots().some((b) => b.voterId === voterId)
  );
}

export function resetElections(): void {
  try {
    window.localStorage.removeItem(SURVEY_STORAGE_KEY);
    window.localStorage.removeItem(PARLIAMENT_VOTES_STORAGE_KEY);
    window.localStorage.removeItem(PRESIDENT_VOTES_STORAGE_KEY);
    window.localStorage.removeItem(ELECTIONS_CLOSED_KEY);
  } catch {
    // Ignore storage errors
  }
  syncElectionsToCloud();
}

export function computeElectionResults(): ComputedElectionResults {
  const parties = loadParties();
  const users = loadManagedUsers();
  const avatarsMap = loadParliamentAvatars();
  const presBallots = loadPresidentVoteBallots();
  const parlBallots = loadParliamentVoteBallots();
  const closedByAdmin = isElectionsClosedByAdmin();

  const userById = new Map(users.map((u) => [u.id, u]));
  const userByNr = new Map(
    users
      .filter((u) => Boolean(u.registrationNumber))
      .map((u) => [normalizeNR(u.registrationNumber!), u]),
  );

  // Citizens with Traditio citizenship (NR) and active political permission
  const eligibleCitizensCount = users.filter(
    (u) => Boolean(u.registrationNumber?.trim()) && u.politicalPermission !== false,
  ).length;

  const presMap = new Map<string, CandidateResultEntry>();
  const parlMap = new Map<string, CandidateResultEntry>();
  let presIdx = 0;
  let parlIdx = 0;

  for (const party of parties) {
    if (party.blockedByAdmin) continue;
    for (const member of party.members) {
      if (member.candidateRole !== 'presidente' && member.candidateRole !== 'parlamentar') {
        continue;
      }

      const matchedUser =
        (member.userId ? userById.get(member.userId) : undefined) ??
        userByNr.get(normalizeNR(member.registrationNumber));

      const savedAvatar =
        (member.userId && avatarsMap[member.userId]) ||
        (matchedUser?.id && avatarsMap[matchedUser.id]);

      const isPres = member.candidateRole === 'presidente';
      const id = `${party.id}::${member.id}`;
      const entry: CandidateResultEntry = {
        id,
        memberId: member.id,
        userId: matchedUser?.id ?? member.userId,
        registrationNumber: member.registrationNumber,
        fullName: member.fullName,
        partyId: party.id,
        partyAcronym: party.acronym,
        partyName: party.name,
        photoUrl: matchedUser?.photoUrl,
        avatarId:
          savedAvatar || AVATAR_ORDER[(isPres ? presIdx : parlIdx) % AVATAR_ORDER.length],
        votes: 0,
        percent: 0,
        breakdown: emptyBreakdown(),
      };

      if (isPres) {
        presMap.set(id, entry);
        presIdx += 1;
      } else {
        parlMap.set(id, entry);
        parlIdx += 1;
      }
    }
  }

  // Tally President votes
  let presNullVotes = 0;
  const presNullBreakdown = emptyBreakdown();
  const presVoters: VoterAttendanceEntry[] = [];

  for (const ballot of presBallots) {
    const resolvedName =
      ballot.voterName || userById.get(ballot.voterId)?.fullName || 'Eleitor';
    presVoters.push({
      voterId: ballot.voterId,
      voterName: resolvedName,
      savedAt: ballot.savedAt,
    });

    if (ballot.nullVote || !ballot.candidateId) {
      presNullVotes += 1;
      addSurveyToBreakdown(presNullBreakdown, ballot.surveyAnswers);
    } else {
      const target = presMap.get(ballot.candidateId);
      if (target) {
        target.votes += 1;
        addSurveyToBreakdown(target.breakdown, ballot.surveyAnswers);
      } else {
        presNullVotes += 1;
        addSurveyToBreakdown(presNullBreakdown, ballot.surveyAnswers);
      }
    }
  }

  const presList = Array.from(presMap.values()).sort(
    (a, b) => b.votes - a.votes || a.fullName.localeCompare(b.fullName, 'pt-BR'),
  );
  const presTotalVotes = presList.reduce((acc, c) => acc + c.votes, 0) + presNullVotes;
  for (const c of presList) {
    c.percent = presTotalVotes > 0 ? Math.round((c.votes / presTotalVotes) * 100) : 0;
  }
  const presNullPercent = presTotalVotes > 0 ? Math.round((presNullVotes / presTotalVotes) * 100) : 0;

  // Mathematical closure for President: > 50% of eligible citizens' votes (impossible to be overtaken)
  const presLeader = presList[0] ?? null;
  const presMathematicallyClosed = Boolean(
    presLeader &&
      presLeader.votes > 0 &&
      eligibleCitizensCount > 0 &&
      (presLeader.votes > eligibleCitizensCount / 2 ||
        presVoters.length >= eligibleCitizensCount),
  );
  const isPresClosed = closedByAdmin || presMathematicallyClosed;
  const electedPresidentId =
    isPresClosed && presLeader && presLeader.votes > 0 ? presLeader.id : null;
  if (electedPresidentId && presLeader) {
    presLeader.electedRole = 'Presidente';
  }

  // Tally Parliament votes
  let parlNullVotes = 0;
  const parlNullBreakdown = emptyBreakdown();
  const parlVoters: VoterAttendanceEntry[] = [];

  for (const ballot of parlBallots) {
    const resolvedName =
      ballot.voterName || userById.get(ballot.voterId)?.fullName || 'Eleitor';
    parlVoters.push({
      voterId: ballot.voterId,
      voterName: resolvedName,
      savedAt: ballot.savedAt,
    });

    if (ballot.nullVote || ballot.candidateIds.length === 0) {
      parlNullVotes += 1;
      addSurveyToBreakdown(parlNullBreakdown, ballot.surveyAnswers);
    } else {
      let countedAny = false;
      for (const cid of ballot.candidateIds.slice(0, 2)) {
        const target = parlMap.get(cid);
        if (target) {
          target.votes += 1;
          addSurveyToBreakdown(target.breakdown, ballot.surveyAnswers);
          countedAny = true;
        }
      }
      if (!countedAny) {
        parlNullVotes += 1;
        addSurveyToBreakdown(parlNullBreakdown, ballot.surveyAnswers);
      }
    }
  }

  const parlList = Array.from(parlMap.values()).sort(
    (a, b) => b.votes - a.votes || a.fullName.localeCompare(b.fullName, 'pt-BR'),
  );
  const parlTotalVotes = parlList.reduce((acc, c) => acc + c.votes, 0) + parlNullVotes;
  for (const c of parlList) {
    c.percent = parlTotalVotes > 0 ? Math.round((c.votes / parlTotalVotes) * 100) : 0;
  }
  const parlNullPercent = parlTotalVotes > 0 ? Math.round((parlNullVotes / parlTotalVotes) * 100) : 0;

  // Mathematical closure for Parliament (cascading: 1st = PM, 2nd & 3rd = Parlamentar)
  const remainingParlVoters = Math.max(0, eligibleCitizensCount - parlVoters.length);
  const seatsToFill = Math.min(3, parlList.length);
  const electedRolesById: Record<string, 'Primeiro Ministro' | 'Parlamentar'> = {};
  let guaranteedSeatsCount = 0;

  if (closedByAdmin) {
    for (let i = 0; i < seatsToFill; i += 1) {
      if (parlList[i].votes > 0) {
        const role: 'Primeiro Ministro' | 'Parlamentar' =
          i === 0 ? 'Primeiro Ministro' : 'Parlamentar';
        electedRolesById[parlList[i].id] = role;
        parlList[i].electedRole = role;
      }
    }
  } else if (eligibleCitizensCount > 0) {
    for (let i = 0; i < seatsToFill; i += 1) {
      const current = parlList[i];
      const nextVotes = parlList[i + 1]?.votes ?? 0;
      const isMathematicallyLocked =
        current.votes > 0 &&
        (nextVotes + remainingParlVoters < current.votes || remainingParlVoters === 0);

      if (isMathematicallyLocked) {
        const role: 'Primeiro Ministro' | 'Parlamentar' =
          i === 0 ? 'Primeiro Ministro' : 'Parlamentar';
        electedRolesById[current.id] = role;
        current.electedRole = role;
        guaranteedSeatsCount += 1;
      } else {
        break; // Cascade stops when a position is not yet mathematically locked
      }
    }
  }

  const parlMathematicallyClosed = Boolean(
    seatsToFill > 0 &&
      parlTotalVotes > 0 &&
      eligibleCitizensCount > 0 &&
      (guaranteedSeatsCount >= seatsToFill || remainingParlVoters === 0),
  );
  const isParlClosed = closedByAdmin || parlMathematicallyClosed;

  presVoters.sort((a, b) => a.voterName.localeCompare(b.voterName, 'pt-BR'));
  parlVoters.sort((a, b) => a.voterName.localeCompare(b.voterName, 'pt-BR'));

  return {
    eligibleCitizensCount,
    closedByAdmin,
    president: {
      candidates: presList,
      nulls: {
        votes: presNullVotes,
        percent: presNullPercent,
        breakdown: presNullBreakdown,
      },
      totalVotes: presTotalVotes,
      voters: presVoters,
      mathematicallyClosed: presMathematicallyClosed,
      isClosed: isPresClosed,
      electedCandidateId: electedPresidentId,
    },
    parliament: {
      candidates: parlList,
      nulls: {
        votes: parlNullVotes,
        percent: parlNullPercent,
        breakdown: parlNullBreakdown,
      },
      totalVotes: parlTotalVotes,
      voters: parlVoters,
      mathematicallyClosed: parlMathematicallyClosed,
      isClosed: isParlClosed,
      electedRolesById,
    },
  };
}

/**
 * Automatically grants the official role & privileges to mathematically/officially elected candidates.
 */
export function syncElectedRolesFromCurrentResults(): ComputedElectionResults {
  const results = computeElectionResults();
  const users = loadManagedUsers();
  const userById = new Map(users.map((u) => [u.id, u]));
  const userByNr = new Map(
    users
      .filter((u) => Boolean(u.registrationNumber))
      .map((u) => [normalizeNR(u.registrationNumber!), u]),
  );

  function grantRole(
    cand: CandidateResultEntry,
    targetRole: 'Presidente' | 'Primeiro Ministro' | 'Parlamentar',
  ) {
    const targetUser =
      (cand.userId ? userById.get(cand.userId) : undefined) ??
      userByNr.get(normalizeNR(cand.registrationNumber));
    if (!targetUser) return;
    if (targetUser.role === targetRole) return;
    updateManagedUser(targetUser.id, { role: targetRole });
    logActivity(
      'Sistema Eleitoral',
      'adm',
      `${targetUser.fullName} eleito(a) e empossado(a) automaticamente no cargo de ${targetRole}.`,
    );
  }

  if (results.president.electedCandidateId) {
    const winner = results.president.candidates.find(
      (c) => c.id === results.president.electedCandidateId,
    );
    if (winner) grantRole(winner, 'Presidente');
  }

  for (const cand of results.parliament.candidates) {
    const role = results.parliament.electedRolesById[cand.id];
    if (role) {
      grantRole(cand, role);
    }
  }

  return results;
}
