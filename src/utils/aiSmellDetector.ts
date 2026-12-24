export interface AiSmellIssue {
  category: 'cliche' | 'acting' | 'connector' | 'contrast_template' | 'preachy_ending' | 'structure';
  categoryLabel: string;
  matched: string;
  snippet: string;
  fixHint: string;
}

export interface AiSmellReport {
  score: number; // 0 (natural human) .. 100 (heavy AI)
  grade: 'natural' | 'mild' | 'heavy';
  summary: string;
  issues: AiSmellIssue[];
}

interface PatternRule {
  category: AiSmellIssue['category'];
  categoryLabel: string;
  regex: RegExp;
  weight: number;
  fixHint: string;
}

const PATTERN_RULES: PatternRule[] = [
  {
    category: 'cliche',
    categoryLabel: '伪文艺/散文腔套词',
    regex:
      /城市的褶皱|时间的缝隙|生活的缝隙|命运的齿轮|空气中弥漫着|某种难以言说|说不清道不明|悄然|悄无声息|恍惚间|泛起一丝涟漪|泛起涟漪|微光|双向奔赴|温柔以待|松弛感|烟火气|无声的战役|一记耳光|耐人寻味|发人深省|令人唏嘘|跃然纸上|娓娓道来|细思极恐/g,
    weight: 8,
    fixHint: '直接删掉空泛文艺词，改写具体物件、动作或直白大白话',
  },
  {
    category: 'acting',
    categoryLabel: '舞台腔假动作',
    regex:
      /嘴角微微上扬|嘴角勾起|眼眶微微泛红|眼眶湿润|深吸一口气|缓缓开口|愣在原地|若有所思|不禁感慨|那一刻[，,]?(?:我|他|她)突然明白|沉默在空气中蔓延|空气仿佛凝固|喉结滚动|指节泛白|眼神坚定/g,
    weight: 9,
    fixHint: '删掉 AI 表演动作，换成普通人真实会做的自然小动作或直接进对话',
  },
  {
    category: 'connector',
    categoryLabel: '论文腔/黑话/虚词',
    regex:
      /总而言之|综上所述|不可否认的是?|换句话说|值得一提的是|毫无疑问|由此可见|归根结底|某种程度上|在这个快节奏的时代|在这个充满[^，。！？\n]{1,12}的时代|不得不承认|试想一下|值得我们深思|反观|诚然|底层逻辑|降维打击|赋能|抓手|颗粒度/g,
    weight: 8,
    fixHint: '删掉过渡套词，下一句直接说事或亮观点',
  },
  {
    category: 'contrast_template',
    categoryLabel: '死板对立句式',
    regex:
      /不是[^，。！？\n]{1,28}而是|与其说[^，。！？\n]{1,28}(?:倒)?不如说|真正[^，。！？\n]{1,16}的[，,]?(?:往往|其实)?(?:不是|是)|不仅[^，。！？\n]{1,22}而且|一方面[^，。！？\n]{1,24}另一方面/g,
    weight: 10,
    fixHint: '拆掉“不是…而是…/与其说…不如说…”，直接说它到底是什么',
  },
  {
    category: 'preachy_ending',
    categoryLabel: '强行升华/说教金句',
    regex:
      /这背后折射出|生活何尝不是如此|人生何尝不是如此|愿我们都能|愿你在[^，。！？\n]{1,18}|成年人的崩溃|成年人的世界|人生从来不是|真正的成熟|这大概就是[^，。！？\n]{1,12}吧|学会与自己和解|写在最后/g,
    weight: 12,
    fixHint: '删掉说教总结和鸡汤金句，把具体的事写完就干脆停住',
  },
  {
    category: 'structure',
    categoryLabel: '生造比喻套路',
    regex:
      /仿佛一只无形的手|一只无形的手|宛如一面镜子|如同一把[^，。！？\n]{1,8}|像一根刺扎在|像一把无形的/g,
    weight: 8,
    fixHint: '去掉生硬比喻，用具体事实说明感受或后果',
  },
];

function extractSentenceSnippet(text: string, index: number, matchLength: number): string {
  const startBounds = text.slice(0, index);
  const lastBreak = Math.max(
    startBounds.lastIndexOf('\n'),
    startBounds.lastIndexOf('。'),
    startBounds.lastIndexOf('！'),
    startBounds.lastIndexOf('？')
  );
  const s = lastBreak >= 0 ? lastBreak + 1 : Math.max(0, index - 24);
  const rest = text.slice(index + matchLength);
  const nextBreakCandidates = [
    rest.indexOf('\n'),
    rest.indexOf('。'),
    rest.indexOf('！'),
    rest.indexOf('？'),
  ].filter((n) => n >= 0);
  const nextRel = nextBreakCandidates.length > 0 ? Math.min(...nextBreakCandidates) + 1 : 28;
  const e = Math.min(text.length, index + matchLength + nextRel);
  const raw = text.slice(s, e).trim().replace(/\s+/g, ' ');
  return raw.length > 72 ? `${raw.slice(0, 72)}…` : raw;
}

/**
 * Strips fenced code blocks and image markdown so tutorial code/prompts do not cause false positives.
 */
function stripNonProseMarkdown(text: string): string {
  return (text || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ');
}

export function detectAiSmell(rawText: string): AiSmellReport {
  const prose = stripNonProseMarkdown(rawText).trim();
  if (prose.length < 30) {
    return {
      score: 0,
      grade: 'natural',
      summary: '字数较少，暂未检出明显 AI 腔。',
      issues: [],
    };
  }

  const issues: AiSmellIssue[] = [];
  let rawScore = 0;

  for (const rule of PATTERN_RULES) {
    const regex = new RegExp(rule.regex.source, rule.regex.flags);
    let m: RegExpExecArray | null;
    while ((m = regex.exec(prose)) !== null) {
      rawScore += rule.weight;
      if (issues.length < 24) {
        issues.push({
          category: rule.category,
          categoryLabel: rule.categoryLabel,
          matched: m[0],
          snippet: extractSentenceSnippet(prose, m.index, m[0].length),
          fixHint: rule.fixHint,
        });
      }
    }
  }

  // Structural check 1: High frequency of translation-ese "当……时/的时候" openers
  const whenMatches = prose.match(/(?:^|[。！？\n])\s*当[^，。！？\n]{2,20}(?:时|的时候)/g) || [];
  if (whenMatches.length >= 2) {
    rawScore += (whenMatches.length - 1) * 8;
    issues.push({
      category: 'structure',
      categoryLabel: '翻译腔“当…时”过多',
      matched: `“当……时”出现 ${whenMatches.length} 次`,
      snippet: (whenMatches[0] || '').trim(),
      fixHint: '把“当……的时候”改成自然中文顺序（如“晚上刚进门”“一听说这事”）',
    });
  }

  // Structural check 2: High frequency of "其实/本质上/说白了/说到底" crutch words
  const crutchMatches = prose.match(/其实|本质上|说白了|说到底/g) || [];
  if (crutchMatches.length >= 4) {
    rawScore += (crutchMatches.length - 3) * 5;
    issues.push({
      category: 'connector',
      categoryLabel: '口头禅虚词堆砌',
      matched: `“其实/本质上/说白了/说到底”共 ${crutchMatches.length} 次`,
      snippet: '高频垫话词会显出明显的 AI 议论文口吻',
      fixHint: '删掉多余的“其实/本质上/说到底”，直接陈述事实',
    });
  }

  // Structural check 3: PPT-style "**关键词**：解释" bullet prose
  const pptLeadMatches = prose.match(/(?:^|\n)\s*(?:[-*•\d.]+\s*)?\*\*[^*\n]{2,16}\*\*\s*[：:]/g) || [];
  if (pptLeadMatches.length >= 3) {
    rawScore += (pptLeadMatches.length - 2) * 7;
    issues.push({
      category: 'structure',
      categoryLabel: 'PPT 列表腔（加粗词+冒号）',
      matched: `“**关键词**：”结构出现 ${pptLeadMatches.length} 次`,
      snippet: (pptLeadMatches[0] || '').trim(),
      fixHint: '去掉“加粗词+冒号”的 PPT 汇报体，融进自然叙述段落',
    });
  }

  // Structural check 4: Excessive em-dashes "——"
  const dashMatches = prose.match(/——/g) || [];
  if (dashMatches.length >= 3) {
    rawScore += (dashMatches.length - 2) * 5;
    issues.push({
      category: 'structure',
      categoryLabel: '破折号泛滥',
      matched: `破折号“——”出现 ${dashMatches.length} 次`,
      snippet: '高频使用破折号解释说明是中文 AI 文本的典型特征',
      fixHint: '大部分破折号改成逗号、句号，或直接拆成两句短话',
    });
  }

  const score = Math.min(100, Math.round(rawScore));
  const grade: AiSmellReport['grade'] =
    score >= 35 ? 'heavy' : score >= 14 ? 'mild' : 'natural';

  const summary =
    grade === 'natural'
      ? '整体口吻较自然，未检出明显 AI 套话。'
      : grade === 'mild'
      ? `检出 ${issues.length} 处轻度 AI 痕迹（如套话或固定句式），建议一键精修洗掉。`
      : `检出 ${issues.length} 处明显 AI 腔（翻译腔/对立句式/伪文艺或说教结尾），强烈建议一键洗稿改成人话。`;

  return { score, grade, summary, issues };
}

/**
 * Formats detected AI-smell issues into a surgical rewrite checklist injected directly into /api/deai-rewrite.
 */
export function buildTargetedDeAiChecklist(report: AiSmellReport): string {
  if (!report.issues.length) return '';
  const lines = report.issues.slice(0, 14).map(
    (it, idx) => `${idx + 1}. 【${it.categoryLabel}】命中「${it.matched}」（原句：${it.snippet}）→ ${it.fixHint}`
  );
  return `\n\n【系统已扫描出本文具体的 ${report.issues.length} 处 AI 味病灶（请逐条定点清除，绝不留情）】：\n${lines.join('\n')}`;
}
