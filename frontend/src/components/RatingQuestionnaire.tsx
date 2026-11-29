import React, { useMemo } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Clapperboard,
  Flame,
  Layers,
  Music,
  RotateCcw,
  Sparkles,
  Timer,
  Users,
  Check,
} from 'lucide-react';

export interface QuestionnaireCriterion {
  id: string;
  label: string;
  shortLabel: string;
  description: string;
  weight: number;
  icon: React.FC<{ className?: string }>;
}

export type CriterionAnswer = number | 'na' | null;
export type QuestionnaireAnswers = Record<string, CriterionAnswer>;

const normalizeGenre = (genre: string): string =>
  genre
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();

const resolveGenreWeights = (
  genres?: string[],
): { weights: Record<string, number>; matchedGenres: string[] } => {
  const weights: Record<string, number> = {
    story: 3,
    entertainment: 3,
    acting: 2,
    pacing: 2,
    visuals: 1,
    sound: 1,
  };

  if (!genres || genres.length === 0) {
    return { weights, matchedGenres: [] };
  }

  const matchedGenres: string[] = [];
  let hasActingHeavyGenre = false;
  let isDocumentary = false;

  for (const rawGenre of genres) {
    const g = normalizeGenre(rawGenre);
    let matched = false;

    if (g.includes('music')) {
      weights.sound = Math.max(weights.sound, 3);
      matched = true;
    } else if (g.includes('animac') || g.includes('animat')) {
      weights.visuals = Math.max(weights.visuals, 3);
      matched = true;
    } else if (
      g.includes('ficcao') ||
      g.includes('sci-fi') ||
      g.includes('science fiction') ||
      g.includes('fantasia') ||
      g.includes('fantasy')
    ) {
      weights.visuals = Math.max(weights.visuals, 2);
      matched = true;
    } else if (g.includes('acao') || g.includes('action') || g.includes('aventura') || g.includes('adventure')) {
      weights.visuals = Math.max(weights.visuals, 2);
      weights.pacing = Math.max(weights.pacing, 3);
      matched = true;
    } else if (g.includes('terror') || g.includes('horror') || g.includes('suspense') || g.includes('thriller')) {
      weights.sound = Math.max(weights.sound, 2);
      weights.pacing = Math.max(weights.pacing, 3);
      matched = true;
    } else if (
      g.includes('drama') ||
      g.includes('crime') ||
      g.includes('misterio') ||
      g.includes('mystery') ||
      g.includes('romance')
    ) {
      weights.acting = Math.max(weights.acting, 3);
      hasActingHeavyGenre = true;
      matched = true;
    } else if (g.includes('comedia') || g.includes('comedy')) {
      weights.pacing = Math.max(weights.pacing, 3);
      matched = true;
    } else if (g.includes('document')) {
      weights.pacing = Math.max(weights.pacing, 3);
      isDocumentary = true;
      matched = true;
    }

    if (matched && !matchedGenres.includes(rawGenre)) {
      matchedGenres.push(rawGenre);
    }
  }

  if (isDocumentary && !hasActingHeavyGenre) {
    weights.acting = 1;
  }

  return { weights, matchedGenres };
};

export const getCriteriaForMedia = (
  mediaType: 'movie' | 'serie',
  genres?: string[],
): { criteria: QuestionnaireCriterion[]; matchedGenres: string[] } => {
  const { weights, matchedGenres } = resolveGenreWeights(genres);

  const criteria: QuestionnaireCriterion[] = [
    {
      id: 'story',
      label: 'Roteiro & História',
      shortLabel: 'Roteiro',
      description: 'Enredo, diálogos e desenvolvimento',
      weight: weights.story,
      icon: BookOpen,
    },
    {
      id: 'entertainment',
      label: 'Entretenimento & Impacto',
      shortLabel: 'Impacto',
      description: 'O quanto te prendeu, emocionou ou marcou',
      weight: weights.entertainment,
      icon: Flame,
    },
    {
      id: 'acting',
      label: 'Atuações & Personagens',
      shortLabel: 'Atuações',
      description: 'Elenco, química e carisma',
      weight: weights.acting,
      icon: Users,
    },
    mediaType === 'movie'
      ? {
          id: 'pacing',
          label: 'Ritmo & Duração',
          shortLabel: 'Ritmo',
          description: 'Fluidez da narrativa, sem enrolação',
          weight: weights.pacing,
          icon: Timer,
        }
      : {
          id: 'pacing',
          label: 'Consistência',
          shortLabel: 'Consistência',
          description: 'Equilíbrio entre episódios e temporadas',
          weight: weights.pacing,
          icon: Layers,
        },
    {
      id: 'visuals',
      label: 'Visual & Direção',
      shortLabel: 'Visual',
      description: 'Fotografia, efeitos e direção de arte',
      weight: weights.visuals,
      icon: Clapperboard,
    },
    {
      id: 'sound',
      label: 'Trilha Sonora & Som',
      shortLabel: 'Trilha',
      description: 'Músicas, ambientação e mixagem',
      weight: weights.sound,
      icon: Music,
    },
  ];

  return { criteria, matchedGenres };
};

export const getScoreVerdict = (
  score: number,
): { label: string; badgeClass: string } => {
  if (score <= 0) {
    return {
      label: 'Selecione uma nota',
      badgeClass: 'bg-zinc-800/80 text-zinc-400 border-zinc-700/60',
    };
  }
  if (score >= 9.5) {
    return {
      label: 'Obra-prima',
      badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    };
  }
  if (score >= 8.5) {
    return {
      label: 'Excelente',
      badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    };
  }
  if (score >= 7.5) {
    return {
      label: 'Muito bom',
      badgeClass: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
    };
  }
  if (score >= 6.5) {
    return {
      label: 'Bom',
      badgeClass: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
    };
  }
  if (score >= 5.0) {
    return {
      label: 'Mediano',
      badgeClass: 'bg-zinc-700/40 text-zinc-300 border-zinc-600/50',
    };
  }
  if (score >= 3.0) {
    return {
      label: 'Fraco',
      badgeClass: 'bg-orange-500/15 text-orange-300 border-orange-500/30',
    };
  }
  return {
    label: 'Ruim',
    badgeClass: 'bg-red-500/15 text-red-300 border-red-500/30',
  };
};

interface RatingQuestionnaireProps {
  mediaType: 'movie' | 'serie';
  genres?: string[];
  answers: QuestionnaireAnswers;
  onChangeAnswer: (criterionId: string, value: CriterionAnswer) => void;
  includeSummaryInComment: boolean;
  onToggleIncludeSummary: (checked: boolean) => void;
  onApply: (roundedScore: number, summaryText: string | null) => void;
  onBack: () => void;
  onReset: () => void;
}

const SCORE_OPTIONS = [0, 1, 2, 3, 4, 5];

export const RatingQuestionnaire: React.FC<RatingQuestionnaireProps> = ({
  mediaType,
  genres,
  answers,
  onChangeAnswer,
  includeSummaryInComment,
  onToggleIncludeSummary,
  onApply,
  onBack,
  onReset,
}) => {
  const { criteria, matchedGenres } = useMemo(
    () => getCriteriaForMedia(mediaType, genres),
    [mediaType, genres],
  );

  const calculation = useMemo(() => {
    let weightedSum = 0;
    let totalWeight = 0;
    let answeredCount = 0;
    let skippedCount = 0;

    for (const c of criteria) {
      const val = answers[c.id];
      if (typeof val === 'number') {
        weightedSum += val * c.weight;
        totalWeight += c.weight;
        answeredCount++;
      } else if (val === 'na') {
        skippedCount++;
      }
    }

    if (totalWeight === 0) {
      return {
        answeredCount,
        skippedCount,
        rawScore: null as number | null,
        roundedScore: null as number | null,
      };
    }

    const rawScore = (weightedSum / (totalWeight * 5)) * 10;
    const roundedScore = Math.min(10, Math.max(0.5, Math.round(rawScore * 2) / 2));

    return {
      answeredCount,
      skippedCount,
      rawScore,
      roundedScore,
    };
  }, [answers, criteria]);

  const hasAnyInteraction =
    calculation.answeredCount > 0 || calculation.skippedCount > 0;

  const buildSummaryText = (): string => {
    const parts = criteria
      .filter((c) => typeof answers[c.id] === 'number')
      .map((c) => `${c.shortLabel}: ${answers[c.id]}/5`);
    return `Avaliação por critérios: ${parts.join(' • ')}`;
  };

  const handleApply = () => {
    if (calculation.roundedScore === null) return;
    const summary = includeSummaryInComment ? buildSummaryText() : null;
    onApply(calculation.roundedScore, summary);
  };

  const verdict = getScoreVerdict(calculation.roundedScore ?? 0);

  return (
    <div className="flex flex-col flex-1 min-h-0">
      {/* Sub-header */}
      <div className="px-5 sm:px-6 pt-4 pb-3 flex items-center justify-between gap-3 border-b border-white/[0.06]">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-400 hover:text-white transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Voltar para avaliação
        </button>

        <div className="flex items-center gap-2">
          <span className="text-[11px] text-zinc-500 font-medium">
            {calculation.answeredCount}/{criteria.length} avaliados
          </span>
          {hasAnyInteraction && (
            <button
              type="button"
              onClick={onReset}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/80 transition-colors cursor-pointer"
              title="Limpar respostas"
            >
              <RotateCcw className="w-3 h-3" />
              Limpar
            </button>
          )}
        </div>
      </div>

      {/* Criteria List */}
      <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-4 space-y-2.5">
        <div className="flex flex-col gap-1.5 mb-1">
          <p className="text-xs text-zinc-400 leading-relaxed">
            Dê uma nota de <span className="text-zinc-200 font-semibold">0 a 5</span> para os aspectos que fizerem sentido. Critérios com peso maior influenciam mais na nota final; você pode pular qualquer item com <span className="text-zinc-200 font-semibold">N/A</span>.
          </p>
          {matchedGenres.length > 0 && (
            <div className="inline-flex items-center gap-1.5 self-start px-2.5 py-1 rounded-lg bg-indigo-500/10 border border-indigo-500/20 text-[11px] text-indigo-300 font-medium">
              <Sparkles className="w-3 h-3 text-indigo-400 shrink-0" />
              <span>Pesos adaptados para: {matchedGenres.join(', ')}</span>
            </div>
          )}
        </div>

        {criteria.map((criterion) => {
          const Icon = criterion.icon;
          const currentVal = answers[criterion.id] ?? null;
          const isSkipped = currentVal === 'na';

          return (
            <div
              key={criterion.id}
              className={`rounded-2xl border p-3 sm:p-3.5 transition-all ${
                isSkipped
                  ? 'bg-zinc-900/25 border-white/[0.04] opacity-60'
                  : typeof currentVal === 'number'
                    ? 'bg-zinc-900/75 border-indigo-500/25 shadow-sm'
                    : 'bg-zinc-900/45 border-white/[0.06] hover:border-white/[0.1]'
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-4">
                {/* Left: Criterion Info */}
                <div className="flex items-start gap-2.5 min-w-0">
                  <div
                    className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 border ${
                      typeof currentVal === 'number'
                        ? 'bg-indigo-500/15 border-indigo-500/30 text-indigo-300'
                        : 'bg-zinc-800/70 border-white/[0.05] text-zinc-400'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-sm font-semibold text-zinc-100 leading-tight">
                        {criterion.label}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold tracking-wide ${
                          criterion.weight === 3
                            ? 'bg-indigo-500/15 text-indigo-300 border border-indigo-500/25'
                            : criterion.weight === 2
                              ? 'bg-zinc-800 text-zinc-300 border border-zinc-700/70'
                              : 'bg-zinc-900 text-zinc-500 border border-zinc-800'
                        }`}
                        title={`Peso ${criterion.weight} no cálculo final`}
                      >
                        Peso {criterion.weight}x
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-500 mt-0.5 leading-snug">
                      {criterion.description}
                    </p>
                  </div>
                </div>

                {/* Right: 0-5 Score Pills + N/A */}
                <div className="flex items-center gap-1 sm:gap-1.5 shrink-0 self-end sm:self-center">
                  {SCORE_OPTIONS.map((val) => {
                    const selected = currentVal === val;
                    return (
                      <button
                        key={val}
                        type="button"
                        onClick={() =>
                          onChangeAnswer(criterion.id, selected ? null : val)
                        }
                        className={`w-8 h-8 rounded-xl text-xs font-bold transition-all cursor-pointer border ${
                          selected
                            ? 'bg-amber-400 text-zinc-950 border-amber-300 shadow-md shadow-amber-500/20 scale-105'
                            : 'bg-zinc-950/80 text-zinc-400 border-white/[0.06] hover:border-amber-400/40 hover:text-zinc-100'
                        }`}
                        title={`Nota ${val} de 5`}
                      >
                        {val}
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() =>
                      onChangeAnswer(criterion.id, isSkipped ? null : 'na')
                    }
                    className={`ml-0.5 px-2 h-8 rounded-xl text-[11px] font-semibold transition-all cursor-pointer border ${
                      isSkipped
                        ? 'bg-zinc-700 text-white border-zinc-500'
                        : 'bg-zinc-950/60 text-zinc-500 border-white/[0.05] hover:text-zinc-300 hover:border-zinc-700'
                    }`}
                    title="Pular este critério (não entra na média)"
                  >
                    N/A
                  </button>
                </div>
              </div>
            </div>
          );
        })}

        {/* Optional Summary Checkbox */}
        <label className="flex items-start gap-2.5 p-3 rounded-xl bg-zinc-900/40 border border-white/[0.06] hover:border-white/[0.1] transition-colors cursor-pointer select-none mt-2">
          <button
            type="button"
            role="checkbox"
            aria-checked={includeSummaryInComment}
            onClick={() => onToggleIncludeSummary(!includeSummaryInComment)}
            className={`mt-0.5 w-4 h-4 rounded-md border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
              includeSummaryInComment
                ? 'bg-indigo-600 border-indigo-500 text-white'
                : 'bg-zinc-950 border-zinc-700 text-transparent'
            }`}
          >
            <Check className="w-3 h-3 stroke-[3]" />
          </button>
          <div className="min-w-0">
            <span className="text-xs font-medium text-zinc-200 block">
              Inserir resumo dos critérios no comentário
            </span>
            <span className="text-[11px] text-zinc-500 block mt-0.5">
              Adiciona o detalhamento das suas notas na caixa de resenha para você revisar antes de salvar.
            </span>
          </div>
        </label>
      </div>

      {/* Live Preview & Apply Footer */}
      <div className="px-5 sm:px-6 py-4 border-t border-white/[0.08] bg-zinc-950/95 backdrop-blur-md">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {/* Projected Score */}
          <div className="flex items-center gap-3">
            <div className="flex items-baseline gap-1 px-3 py-1.5 rounded-xl bg-amber-500/10 border border-amber-500/20">
              <span className="text-2xl font-black text-amber-400 tabular-nums leading-none">
                {calculation.roundedScore !== null
                  ? calculation.roundedScore.toFixed(1)
                  : '—'}
              </span>
              <span className="text-[11px] font-semibold text-zinc-500">/10</span>
            </div>

            <div className="min-w-0">
              <span
                className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold border ${verdict.badgeClass}`}
              >
                {calculation.roundedScore !== null
                  ? verdict.label
                  : 'Responda ao menos 1 critério'}
              </span>
              {calculation.rawScore !== null &&
                calculation.roundedScore !== null &&
                Math.abs(calculation.rawScore - calculation.roundedScore) >= 0.05 && (
                  <p className="text-[11px] text-zinc-500 mt-0.5 tabular-nums">
                    Cálculo exato: {calculation.rawScore.toFixed(1)} → arredondado p/ {calculation.roundedScore.toFixed(1)}
                  </p>
                )}
            </div>
          </div>

          {/* Apply Button */}
          <button
            type="button"
            onClick={handleApply}
            disabled={calculation.roundedScore === null}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:bg-zinc-800 disabled:text-zinc-500 text-white text-sm font-semibold transition-all shadow-lg shadow-indigo-600/20 disabled:shadow-none cursor-pointer disabled:cursor-not-allowed"
          >
            <Sparkles className="w-4 h-4" />
            {calculation.roundedScore !== null
              ? `Aplicar Nota (${calculation.roundedScore.toFixed(1)})`
              : 'Aplicar Nota'}
          </button>
        </div>
      </div>
    </div>
  );
};
