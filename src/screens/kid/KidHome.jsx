import { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { useApp, useKid, useKidTheme, useElite } from '../../state/AppContext.jsx'
import { levelFromXp, formatXp, xpToNext, liveStreak, questPay } from '../../lib/xp.js'
import { nextEvolution, storyChapters } from '../../data/kidThemes.js'
import { storyProgress, dragonFight, DRAGON_HP, HERO_HP } from '../../lib/dragonFight.js'
import { dayKey } from '../../lib/dates.js'
import Avatar, { avatarTier, tiersFor } from '../../components/Avatar.jsx'
import { nextMilestone, milestoneWords } from '../../lib/avatarTiers.js'
import { foundingSeason, foundingSeasonChores, FOUNDING_SEASON_CHORES } from '../../data/badges.js'
import { isMarketOpen } from '../../data/marketSkins.js'
import QuestCard from '../../components/QuestCard.jsx'
import { Screen, Card, Button, ProgressBar, Stat, SectionTitle, EmptyState, Banner, Chip } from '../../components/ui.jsx'
import { Words, CountUp, useStillness } from '../../components/Motion.jsx'
import SyncBadge from '../../components/SyncBadge.jsx'
import { navigate } from '../../lib/router.js'
import AppHeader from '../../components/AppHeader.jsx'
import SeasonMoment from '../../components/SeasonMoment.jsx'
import { PickedNotice } from '../../components/KidThemesParent.jsx'
import { useKidSchool } from './useKidSchool.js'
import { familyGoalProgress, planPaused, choreAcceptedToday } from '../../state/reducer.js'
import { weeklyGoalProgress, weeklyGoalMomentKey } from '../../lib/weeklyGoal.js'
import { chime } from '../../lib/chime.js'
import { ClaimMoment, WeeklyGoalMoment, CoinFlight, GoalConfetti, FLY_MS } from '../../components/KidCheers.jsx'
import { levelNews, levelKey } from '../../lib/kidLevel.js'
import { lazyLoad } from '../../lib/lazy.js'
import { CATEGORY_MAP } from '../../data/questTemplates.js'
import ModeBadge, { useLeaderboardMe } from '../../components/ModeBadge.jsx'
import ArenaMoment from '../../components/ArenaMoment.jsx'
// The reward moments' 3D (0.34.0), and fetching it ahead while the phone is idle.
import RewardBurst from '../../gfx/RewardBurst.jsx'
import { warmScene } from '../../gfx/gate.js'
// A child's screens sit in a frame on a computer (styles/desk.css).
import '../../styles/desk.css'

// The level-up moment, for a level reached since this child last looked.
const LevelUpOverlay = lazyLoad(() => import('../../components/LevelUpOverlay.jsx'))

export default function KidHome() {
  const { state, dispatch } = useApp()
  const kid = useKid()
  const theme = useKidTheme()
  const elite = useElite()
  const [levelPop, setLevelPop] = useState(false)
  const school = useKidSchool(kid)
  const [me] = useLeaderboardMe(kid, Boolean(state.demo))
  // Reduce motion, RankUp's own or the device's: the celebrations are words only.
  const deviceStill = useStillness()
  const still = deviceStill || Boolean(state.settings?.reduceMotion)
  // The bonus just claimed, for its moment (components/KidCheers.jsx).
  const [claimed, setClaimed] = useState(null)
  const endClaim = useCallback(() => setClaimed(null), [])
  /* The coins in flight to the coin tile (0.30.0), and how many of them the
     tile is still waiting for: it shows that many fewer until they land, then
     ticks up. */
  const [flight, setFlight] = useState(null)
  const [held, setHeld] = useState(0)
  const landing = useRef(0)
  useEffect(() => () => clearTimeout(landing.current), [])
  // The 3D coins have taken over from the flat ones (0.34.0).
  const [coins3d, setCoins3d] = useState(null)
  // The 3D, fetched ahead where it would run, so a moment never waits for it.
  useEffect(() => warmScene(still), [still])
  // This week's goal reached and its moment not yet shown on this phone.
  const goalKey = kid ? weeklyGoalMomentKey(state, kid.id) : null
  const goalMoment = Boolean(kid && weeklyGoalProgress(state, kid.id).met && !state.seen?.[goalKey])
  /* A level reached since this child last opened Home on this phone
     (lib/kidLevel.js): shown here, once. One the app is already showing
     (it came in by sync) only needs remembering. */
  const { level: levelNow, news } = kid ? levelNews(state, kid) : { level: 0, news: null }
  const showingMine = Boolean(kid && state.pendingLevelUp?.kidId === kid.id)
  const [levelUp, setLevelUp] = useState(null)
  // The goal's chime and confetti wait for a level-up showing to finish.
  const cheerGoal = goalMoment && !levelUp && !showingMine && !news
  const [confetti, setConfetti] = useState(false)
  const endConfetti = useCallback(() => setConfetti(false), [])
  useEffect(() => {
    if (cheerGoal) {
      chime(state, 'goal')
      if (!still) setConfetti(true)
    }
    // Once when the moment appears, not on every change to the state.
  }, [cheerGoal, goalKey])
  useEffect(() => {
    if (!kid) return
    // Its chime is the level-up's own (components/LevelUpOverlay.jsx, 0.32.0).
    if (news && !showingMine && !levelUp) setLevelUp(news)
    if (!state.seen?.[levelKey(kid.id, levelNow)]) dispatch({ type: 'SEE_MOMENT', key: levelKey(kid.id, levelNow) })
    // When the child or their level changes, not on every change to the state.
  }, [kid?.id, levelNow, showingMine])

  if (!kid) return null

  const { level, intoLevel, needed, progress } = levelFromXp(kid.xp)
  const tier = avatarTier(level, theme)
  const story = storyProgress(state, kid)
  const evolution = nextEvolution(kid.themeId, level, story)
  const milestone = nextMilestone(level, theme, evolution)
  // Season 1, the Founding Season: its badge, earned by doing chores.
  const founding = foundingSeason(state)
  const foundingNow = Boolean(founding && Date.now() >= founding.start && Date.now() < founding.end)
  const foundingDone = foundingNow ? foundingSeasonChores(state, kid) : 0
  /* Themes told as a story (Block Craft): the newest chapter not yet
     watched, and the dragon fight while it is on. */
  const chapters = storyChapters(kid.themeId, level, story)
  const unwatched = chapters.filter((c) => c.chapter !== 'dragon' && !kid.storySeen?.[c.chapter])
  const newChapter = unwatched[unwatched.length - 1] || null
  const fight = dragonFight(state, kid)
  const fightOn = fight.active && !fight.defeatedAt
  const fightNews = fightOn ? fight.events.filter((e) => e.at > (kid.storySeen?.dragon || 0)).length : 0
  const quests = state.quests.filter((q) => q.kidId === kid.id)
  const active = quests.filter((q) => q.status === 'assigned' || q.status === 'redo')
  const waiting = quests.filter((q) => q.status === 'submitted')
  /*
   * The way forward, said for where the child actually is, and the first
   * thing under their name. It used to be a "Current quest" row with a
   * "1 / 7" nobody could read, then three number cards, then "Ready for the
   * next challenge?" — so a child opening a fresh phone saw their level
   * three times before being told what to do. Now: the quest, what it pays,
   * and one button. "Nothing left to do, spend a token in the arcade" was
   * once shown to a child in a family that had just been set up: no chore
   * ever assigned and no token to spend, so each case says its own thing.
   */
  const hasTokens = Boolean(state.demo) || (kid.playTokens || 0) > 0
  // A chore sent back comes first: it is the one a parent is waiting on.
  const nextQuest = active.find((q) => q.status === 'redo') || active[0] || null
  // What it pays, worked out exactly as the quest cards and the quest page do.
  const nextPay = nextQuest ? questPay(nextQuest, kid, { elite }) : null
  const next = hasTokens
    ? { icon: '🎮', to: '/kid/arcade', title: 'Nothing left to do', line: 'Spend a token in the arcade.' }
    : waiting.length
      ? { icon: '⏳', to: '/kid/quests', title: 'All sent', line: 'Your parent is checking what you did.' }
      : quests.length
        ? { icon: '✅', to: '/kid/quests', title: 'All done for now', line: 'New quests show up here when your parent adds them.' }
        : { icon: '📜', to: '/kid/quests', title: 'No quests yet', line: 'Ask your parent to give you your first quest.' }
  const week = weeklyGoalProgress(state, kid.id)
  // A day later than today (the server's, after a zone change) counts as claimed.
  const bonusAvailable = !kid.lastLoginBonus || kid.lastLoginBonus < dayKey()

  /* Claim: the bonus is added at once, and the coins fly from the button
     into the coin tile, which ticks up as they land. Under reduce motion,
     the words only (the tile simply shows the new number). */
  const claim = (e) => {
    const button = e.currentTarget.getBoundingClientRect()
    const tile = document.querySelector('[data-testid="coin-tile"]')?.getBoundingClientRect()
    dispatch({ type: 'CLAIM_LOGIN_BONUS', kidId: kid.id })
    setClaimed({ coins: 5 })
    chime(state, 'coin')
    if (still || !tile) return
    /* The tile below the tab bar (a phone, with a card above): brought up
       into view while the coins fly, so the child sees them land and the
       number tick. The coins aim where it will be. */
    const room = window.innerHeight - 100
    const lift = tile.bottom > room ? Math.round(tile.bottom - room) : 0
    if (lift) window.scrollBy({ top: lift, behavior: 'smooth' })
    const y = Math.min(Math.max(tile.top - lift + tile.height / 2, 40), window.innerHeight - 110)
    setFlight({
      key: Date.now(),
      from: { x: button.left + button.width / 2, y: button.top + button.height / 2 },
      to: { x: tile.left + Math.min(28, tile.width / 2), y },
    })
    setHeld(5)
    clearTimeout(landing.current)
    landing.current = setTimeout(() => { setHeld(0); setFlight(null) }, FLY_MS)
  }

  const unreadNotes = state.notes.filter((n) => n.kidId === kid.id && n.from === 'parent' && !n.read)

  /* The cheapest reward still out of reach — the one worth saving for. */
  const nextReward = [...state.rewards]
    .sort((a, b) => a.cost - b.cost)
    .find((r) => r.cost > kid.coins) || [...state.rewards].sort((a, b) => b.cost - a.cost)[0] || null

  return (
    <Screen>
      {/*
        Laid out to match the design: a bar with the app name and the
        theme, then one header card with the avatar on the left and the
        level, XP and bar beside it, with the streak sitting to its right.
        Then the quest you are on, three small cards, and the way forward.
      */}
      <AppHeader theme={theme} />

      <SyncBadge />
      <SeasonMoment />
      {foundingNow && (
        <Card className="mb-3" data-testid="founding-season-banner">
          <div className="flex items-center gap-3">
            <span className="text-2xl" aria-hidden="true">🌟</span>
            <div className="min-w-0 flex-1">
              <div className="font-semibold text-sm">Season 1: the Founding Season</div>
              <div className="text-xs text-muted">
                {foundingDone >= FOUNDING_SEASON_CHORES
                  ? 'You earned the Founding Season badge. It is yours to keep.'
                  : `Do ${FOUNDING_SEASON_CHORES} chores this Season for the Founding Season badge: ${foundingDone} done.`}
              </div>
            </div>
          </div>
        </Card>
      )}
      <ArenaMoment kidId={kid.id} me={me} />
      <PickedNotice who="kid" />
      {/*
        The family's plan is paused: some extras rest for a while, and the
        child is told nothing was lost. Never a price, a plan name or
        anything to buy: that is the parent's business, in Parent Mode.
      */}
      {planPaused(state.family) && (
        <div className="mb-3" data-testid="paused-note">
          <Banner tone="info" icon="⏸️" title="Paused — your progress is safe">
            Your XP, coins and items are all kept. A few extras are resting for a while, and they come back by themselves.
          </Banner>
        </div>
      )}

      {/* The week's goal reached: said once a week, until it is tapped away. */}
      {goalMoment && (
        <WeeklyGoalMoment done={week.done} goal={week.goal} still={still}
          onSeen={() => dispatch({ type: 'SEE_MOMENT', key: goalKey })} />
      )}
      {confetti && <GoalConfetti onDone={endConfetti} />}
      {/* The goal's glass badge settling into its ring (0.34.0): only with the confetti. */}
      {confetti && <RewardBurst kind="goal" anchor='[data-testid="goal-ring"]' color={theme.colors.accent} still={still} />}

      {/* The header card: who you are and how far along you are. */}
      <Card className="mb-3 fx-hero">
        <div className="flex items-center gap-3">
          <Avatar
            theme={theme}
            level={level}
            size={78}
            companion={Boolean(theme.evolution?.companion)}
            frame={elite ? kid.profileFrame : 'none'}
            onTap={() => setLevelPop((p) => !p)}
          />
          <div className="min-w-0 flex-1">
            <Words as="h1" className="font-display text-xl font-extrabold truncate">
              {kid.name}
            </Words>
            {/* One line, so it does not wrap on a narrow phone and push
                the bar down. The form number lives on the chip below. */}
            <p className="text-xs text-muted mb-1.5 truncate">
              Level <CountUp value={level} /> · {formatXp(kid.xp)} XP
            </p>
            <ProgressBar value={progress} max={1} height={9} label="Level progress" />
            <p className="text-[11px] text-muted mt-1">
              Next level: {formatXp(needed - intoLevel)} XP to go
            </p>
            {/* The boost, never the paid plan's name: no plan names on a
                child's screen. Its own line, so neither line wraps. */}
            {elite && <p className="kid-boost text-[11px]">⚡ 1.5× boost</p>}
          </div>
          {/* The streak, beside the avatar as in the design. */}
          <div
            className="text-center shrink-0 px-2.5 py-2 rounded-xl"
            style={{
              background: 'color-mix(in srgb, var(--warn) 14%, transparent)',
              border: '1px solid color-mix(in srgb, var(--warn) 42%, transparent)',
              boxShadow: '0 0 18px -10px var(--warn)',
            }}
          >
            <div className="text-lg leading-none" aria-hidden="true">🔥</div>
            <div className="font-display font-extrabold text-lg leading-none mt-0.5">
              <CountUp value={liveStreak(kid.streak)} />
            </div>
            <div className="text-[9px] uppercase tracking-wider text-muted">Day streak</div>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5 mt-3">
            <ModeBadge mode={me?.mode || 'adventure'} onClick={() => navigate('/kid/leaderboards')} />
            <Chip tone="var(--accent)">Form {tier} / {tiersFor(theme).length}</Chip>
            {/* The one next thing to reach, the nearer of the next form and
                the next world. When, never what: a world nobody has reached
                is a secret. */}
            {milestone && (
              <Chip tone={milestone.kind === 'form' ? undefined : 'var(--accent-2)'} data-testid="next-milestone">
                {milestone.kind === 'form' ? '' : '🔒 '}{milestoneWords(milestone)}
              </Chip>
            )}
        </div>
        {levelPop && (
          <p className="text-xs text-muted mt-2 anim-pop">
            Every quest your parent approves adds XP. {xpToNext(level)} XP per level right now.
          </p>
        )}
      </Card>

      <SectionTitle>Do this next</SectionTitle>
      {nextQuest ? (
        <Card className="mb-3" data-testid="next-up" style={{ borderColor: nextQuest.status === 'redo' ? 'var(--warn)' : 'var(--accent)' }}>
          <div className="flex items-center gap-3">
            <span className="text-3xl shrink-0" aria-hidden="true">{CATEGORY_MAP[nextQuest.category]?.icon || '🎯'}</span>
            <div className="min-w-0 flex-1">
              <div className="font-display font-bold truncate">{nextQuest.title}</div>
              <div className="text-xs text-muted">
                {nextQuest.status === 'redo'
                  ? 'Sent back. Have another go.'
                  : `+${nextPay.xp} XP · ${theme.currency.icon} +${nextPay.coins}`}
              </div>
            </div>
          </div>
          <Button className="w-full mt-3" onClick={() => navigate(`/kid/quest/${nextQuest.id}`)}>
            Start this quest
          </Button>
          <p className="text-[11px] text-muted mt-2 text-center">
            {active.length === 1 ? 'Your last one for now.' : `${active.length - 1} more after this one.`}
          </p>
        </Card>
      ) : (
        <Card
          className="mb-3 flex items-center gap-3"
          data-testid="next-up"
          onClick={() => navigate(next.to)}
          style={{ cursor: 'pointer', borderColor: 'color-mix(in srgb, var(--accent) 45%, var(--line))' }}
        >
          <span className="text-2xl shrink-0" aria-hidden="true">{next.icon}</span>
          <div className="min-w-0 flex-1">
            <div className="font-semibold text-sm">{next.title}</div>
            <div className="text-xs text-muted">{next.line}</div>
          </div>
          <span className="text-muted shrink-0" aria-hidden="true">›</span>
        </Card>
      )}

      {/* The daily chore bonus: offered once a parent has accepted one of
          today's chores, never for simply sending one in or opening the app.
          Right under "Do this next", so on a phone it is in view above the
          tab bar, not half under it at the end of the first screen. */}
      {bonusAvailable && choreAcceptedToday(state, kid.id) && (
        <Card className="mb-3 flex items-center gap-3 kid-bonus" data-testid="chore-bonus">
          <span className="text-2xl" aria-hidden="true">🎁</span>
          <div className="flex-1 min-w-0">
            <div className="font-semibold text-sm">Daily chore bonus</div>
            <div className="text-xs text-muted">+5 {theme.currency.name}: a grown-up accepted a chore of yours today.</div>
          </div>
          <Button className="px-3 py-2 min-h-0 shrink-0" data-testid="claim-bonus" onClick={claim}>
            Claim
          </Button>
        </Card>
      )}
      {/* Just claimed: the world's coins burst out, then it goes by itself. */}
      {claimed && <ClaimMoment coins={claimed.coins} currency={theme.currency} onDone={endClaim} still={still} />}
      {/* While the same coins fly in 3D the flat ones stay, unseen (gx-burst.css). */}
      {flight && (
        <span className="gx-coins" data-gx={coins3d === flight.key ? '' : undefined}>
          <CoinFlight key={flight.key} from={flight.from} to={flight.to} icon={theme.currency.icon} />
        </span>
      )}
      {/* The same coins in gold, with the world's icon on them (0.34.0). Too
          late to keep step with the flat ones, and it is not shown at all. */}
      {flight && !still && (
        <RewardBurst key={flight.key} kind="coins" from={flight.from} to={flight.to} icon={theme.currency.icon}
          still={still} wait={250} onStart={() => setCoins3d(flight.key)} />
      )}

      {/* Three small cards, as in the design. Just under the bonus since
          0.30.0, so the coins claimed land in a tile that is in view. */}
      <div className="flex gap-2 mb-3 anim-stagger">
        {/*
          * Counting, not just displaying.
          *
          * This is the one piece of motion in the app doing a job rather than
          * being nice: a child who watches 158 climb to 203 has felt the
          * reward. One who finds the number already sitting there has been
          * told about it.
          */}
        <Stat
          icon={theme.currency.icon}
          value={<CountUp value={Math.max(0, kid.coins - held)} format={formatXp} />}
          label={theme.currency.name}
          tone="var(--accent)"
          data-testid="coin-tile"
        />
        {/* Chores accepted this week, out of the goal a parent set in
            Settings (lib/weeklyGoal.js). It used to count sent against open,
            which is no goal at all. */}
        <Stat
          icon={week.met ? '🏆' : '🎯'}
          value={`${week.done}/${week.goal}`}
          label="Weekly goal"
          tone="var(--accent-2)"
          title={`${week.done} of ${week.goal} chores accepted this week`}
          data-testid="weekly-goal"
        />
        {/* The design's third card is what you are saving towards. A
            number you cannot spend is a worse thing to look at than the
            reward you are three chores away from. */}
        <Stat
          icon="🎁"
          value={nextReward ? `${theme.currency.icon} ${nextReward.cost}` : '—'}
          label={nextReward ? nextReward.name : 'No rewards set'}
        />
      </div>

      {/* The story: a new chapter to watch, or the fight that is on. */}
      {newChapter && (
        <button
          type="button"
          onClick={() => navigate(`/kid/story/${newChapter.chapter}`)}
          className="card w-full mb-3 p-4 flex items-center gap-3 text-left transition-transform active:scale-[0.98] anim-pop"
          style={{ borderColor: 'var(--accent)', boxShadow: '0 0 22px -10px var(--accent)' }}
        >
          <span className="text-2xl shrink-0" aria-hidden="true">🎬</span>
          <span className="flex-1 min-w-0">
            <span className="block text-[10px] uppercase tracking-wider" style={{ color: 'var(--accent)' }}>New chapter</span>
            <span className="block font-semibold text-sm truncate">{newChapter.label}</span>
            <span className="block text-xs text-muted">Watch the battle.</span>
          </span>
          <span aria-hidden="true" className="text-muted">▶</span>
        </button>
      )}
      {fightOn && (
        <button
          type="button"
          onClick={() => navigate('/kid/dragon')}
          className="card w-full mb-3 p-4 text-left transition-transform active:scale-[0.98]"
          style={{ borderColor: '#c94bff' }}
        >
          <span className="flex items-center gap-3 mb-2">
            <span className="text-2xl shrink-0" aria-hidden="true">🐉</span>
            <span className="flex-1 min-w-0">
              <span className="block font-semibold text-sm">The dragon fight</span>
              <span className="block text-xs text-muted">
                {fightNews ? `${fightNews} new ${fightNews === 1 ? 'move' : 'moves'} to watch.` : 'Every chore you finish is a hit.'}
              </span>
            </span>
            <span aria-hidden="true" className="text-muted">›</span>
          </span>
          <span className="grid grid-cols-2 gap-3 text-[11px]">
            <span>
              <span className="block mb-1">You · {fight.hero}</span>
              <ProgressBar value={fight.hero} max={HERO_HP} height={7} tone="#5ad85a" label="Your health" />
            </span>
            <span>
              <span className="block mb-1">Dragon · {fight.dragon}</span>
              <ProgressBar value={fight.dragon} max={DRAGON_HP} height={7} tone="#c94bff" label="The dragon's health" />
            </span>
          </span>
        </button>
      )}
      {!newChapter && !fightOn && chapters.length > 0 && (
        <button
          type="button"
          onClick={() => navigate(`/kid/story/${chapters.filter((c) => c.chapter !== 'dragon').pop().chapter}`)}
          className="card w-full mb-3 p-3 flex items-center gap-3 text-left transition-transform active:scale-[0.98]"
        >
          <span className="text-xl shrink-0" aria-hidden="true">📖</span>
          <span className="flex-1 min-w-0 text-sm">Your story so far</span>
          <span className="text-xs text-muted">Watch again ▶</span>
        </button>
      )}

      <button
        type="button"
        onClick={() => navigate('/kid/leaderboards')}
        data-testid="open-leaderboards"
        className="card w-full mb-3 p-3 flex items-center gap-3 text-left transition-transform active:scale-[0.98]"
        style={{ borderColor: me?.mode === 'arena' ? '#f05a28' : 'color-mix(in srgb, var(--accent) 45%, var(--line))' }}
      >
        <span className="text-2xl shrink-0" aria-hidden="true">🏆</span>
        <span className="flex-1 min-w-0">
          <span className="block font-semibold text-sm">Leaderboards</span>
          <span className="block text-xs text-muted truncate">
            {me?.mode === 'arena' ? `Racing the world as ${me.nickname}` : 'Chores, XP, streaks, arcade scores and more'}
          </span>
        </span>
        <span aria-hidden="true" className="text-muted">›</span>
      </button>

      {school && (
        <button
          type="button"
          onClick={() => navigate('/kid/school')}
          className="card w-full mb-3 p-3 flex items-center gap-3 text-left transition-transform active:scale-[0.98]"
        >
          <span className="text-2xl shrink-0" aria-hidden="true">{school.stars?.some((s) => s.you) ? '🌟' : '🏫'}</span>
          <span className="flex-1 min-w-0">
            <span className="block font-semibold text-sm truncate">{school.name}</span>
            <span className="block text-xs text-muted">
              {school.stars?.some((s) => s.you)
                ? 'You are a School Star!'
                : school.ranked && school.district_rank
                  ? `#${school.district_rank} in the district. Your chores count!`
                  : 'Your chores count for your school.'}
            </span>
          </span>
          <span aria-hidden="true" className="text-muted">›</span>
        </button>
      )}

      {unreadNotes.length > 0 && (
        <Card className="mb-3" style={{ borderColor: 'var(--accent-2)' }}>
          <SectionTitle>Note from your parent</SectionTitle>
          {unreadNotes.slice(-2).map((n) => (
            <p key={n.id} className="text-sm mb-1">“{n.text}”</p>
          ))}
          <Button variant="soft" className="w-full mt-2" onClick={() => dispatch({ type: 'MARK_NOTES_READ', kidId: kid.id, as: 'kid' })}>
            Got it
          </Button>
        </Card>
      )}

      {state.familyGoal && (
        <Card className="mb-3">
          <SectionTitle>Family goal</SectionTitle>
          <div className="flex justify-between text-sm mb-2">
            <span className="font-semibold">{state.familyGoal.name}</span>
            <span className="text-muted">
              {formatXp(familyGoalProgress(state))} / {formatXp(state.familyGoal.targetXp)} XP
            </span>
          </div>
          <ProgressBar value={familyGoalProgress(state)} max={state.familyGoal.targetXp} height={9} label="Family goal progress" />
        </Card>
      )}

      {/*
        Only while the market is actually open. A card counting down to it would
        be the exact pressure the market is written to avoid putting on a child
        — see the note at the top of data/marketSkins.js.
      */}
      {isMarketOpen() && (
        <button
          type="button"
          onClick={() => navigate('/kid/market')}
          className="card w-full mb-3 p-3 flex items-center gap-3 text-left transition-transform active:scale-[0.98]"
          style={{ borderColor: 'var(--accent)' }}
          data-testid="open-market"
        >
          {/* Padded like the Leaderboards and school rows above it (0.33.0):
              the bag and the arrow sat on the card's very edges. */}
          <span className="text-2xl shrink-0" aria-hidden="true">🛍️</span>
          <span className="flex-1 min-w-0">
            <span className="block font-semibold text-sm">The Sunday Market is open</span>
            <span className="block text-xs text-muted">Skins you cannot get any other day.</span>
          </span>
          <span aria-hidden="true" className="text-muted">›</span>
        </button>
      )}

      <SectionTitle action={<button type="button" className="text-xs text-muted underline" onClick={() => navigate('/kid/quests')}>See all</button>}>
        Today's quests
      </SectionTitle>

      {active.length === 0 ? (
        <EmptyState
          icon="🎉"
          title="Nothing assigned right now"
          body="When your parent adds a quest it shows up here."
        />
      ) : (
        active.slice(0, 4).map((q) => (
          <QuestCard key={q.id} quest={q} currency={theme.currency} onClick={() => navigate(`/kid/quest/${q.id}`)} />
        ))
      )}

      {waiting.length > 0 && (
        <>
          <SectionTitle>Waiting for approval</SectionTitle>
          <Banner tone="info" icon="⏳">
            {waiting.length} {waiting.length === 1 ? 'quest is' : 'quests are'} with your parent. XP lands when they approve.
          </Banner>
        </>
      )}

      {levelUp && !showingMine && (
        <Suspense fallback={null}>
          <LevelUpOverlay levelUp={levelUp} kid={kid} theme={theme} away onClose={() => setLevelUp(null)} />
        </Suspense>
      )}
    </Screen>
  )
}
