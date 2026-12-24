/**
 * Mac 자체 러너: 잡이 끝나도 남는 Mac 하나를 여러 저장소의 러너가 나눠 쓴다. 저장소마다 다시 쓰지 않게 세 가지를 한 곳에서 낸다.
 * - .dna/runner/slot.sh: Mac 전체 자리 잠금. 무거운 명령(xcodebuild·시험)이 저장소를 건너 한꺼번에 몰리지 않는다(잠금은 명령이 끝나거나 죽으면 풀린다). 자리는 root나 나만 바꿀 수 있어야 쓴다
 * - .dna/runner/cache.sh: Mac에 남는 캐시(GitHub 캐시처럼 받고 올리지 않고 APFS 복제 cp -c로 꺼낸다). 쓰지 않은 지 오래된 것은 지운다(쌓이기만 하던 캐시, 2026-10-31)
 * - .dna/runner/job-clean.sh: 러너 잡 훅. 취소된 잡이 남긴 이 사용자의 고아 나무(xcodebuild와 그 위 셸)·시뮬레이터를 잡 앞뒤로 걷는다
 * - check: GitHub macOS 러너를 쓰는 잡과 시간 한도 없는 자체 러너 잡을 막는다(기억보다 검사)
 * @intent rule:dna.checks-guard@1 principle:code.one-implementation@1
 */
import type { DnaConfig } from "../domain/config";
import type { Contribution, DnaModule } from "../domain/module";
import { DNA_CLI } from "../../contracts/cli";
import { DNA_STAMP } from "../domain/stamp";
import { DECLARATION_LABEL } from "../../contracts/declaration";
import { PLACE_DIR } from "../../contracts/place";
import { PRODUCT } from "../../contracts/dna-package";

export const RUNNER_DIR = `${PLACE_DIR}/runner`;
export const SLOT_FILE = `${RUNNER_DIR}/slot.sh`;
export const CACHE_FILE = `${RUNNER_DIR}/cache.sh`;
export const CLEAN_FILE = `${RUNNER_DIR}/job-clean.sh`;
export const DEFAULT_SLOTS = 2;
export const DEFAULT_CACHE_DAYS = 7;
/** slot.sh가 받은 명령에 주는 nice 값: 세션(0)보다 늦게 CPU를 받는다. DNA_RUNNER_NICE로 바꾼다(0이면 그대로) */
export const NICE = 10;
/** GitHub macOS 러너를 일부러 쓰는 잡: runs-on 줄이나 그 바로 위 줄에 이 표시와 까닭을 적는다 */
export const HOSTED_MAC_MARK = "dna: hosted-mac";

const HEAD = `# ${PRODUCT}이 만든다` + DNA_STAMP + ". 고치지 말고 " + DECLARATION_LABEL + "의 runner를 고쳐 `" + DNA_CLI + " apply`";

const slotScript = (slots: number) => `#!/bin/sh
${HEAD}
# Mac 전체 자리 잠금: 이 Mac의 러너들(저장소를 건너)과 Mac 세션이 무거운 명령을 자리 ${slots}개에 나눠 돌린다.
# 쓰기: ${SLOT_FILE} [one|all] -- 명령...   one(기본): 빈 자리 하나를 잡는다. all: 모든 자리를 잡는다(전체 시험처럼 코어를 다 쓰는 명령).
#       sudo ${SLOT_FILE} setup [자리 수]   격리 사용자가 여럿인 Mac에서 관리자가 한 번: 자리 폴더와 파일을 root 것(0755·0444)으로 세운다.
# 자리가 없으면 기다렸다가 받은 명령을 낮은 우선순위(nice ${NICE}, DNA_RUNNER_NICE로 바꿈)로 돌린다. 잠금은 명령이 끝나거나 죽으면 풀린다(flock)
# 자리 파일은 사용자를 건너 하나다: 러너마다 격리 사용자(ghr*)라 HOME 아래에 두면 사용자마다 따로 잠겨 Mac 전체를 막지 못했다(2026-12-23 대화 3655d310675ae7fa5a3a)
# 권한 경계: 잡는 쪽은 읽기로 열고 flock만 한다(flock은 여는 꼴을 가리지 않는다). 폴더·파일을 바꿀 수 있는 것은 root나 나뿐이어야 한다.
#   병합 전 코드가 도는 다른 사용자가 바꿀 수 있는 자리(0777 폴더, 남의 것)는 쓰지 않고 분명히 실패한다(2026-12-23 대화 469d0bd637ae16dd18df)
shared=/Users/Shared; [ -d "$shared" ] || shared=/tmp
dir="\${DNA_RUNNER_SLOTS:-$shared/dna-runner-slots}"
mode=one
if [ "$1" = one ] || [ "$1" = all ] || [ "$1" = setup ]; then mode=$1; shift; fi
[ "$1" = -- ] && shift
n=${slots}
if [ "$mode" = setup ]; then n="\${1:-${slots}}"; set --; fi
[ "$mode" = setup ] || (umask 022; mkdir -p "$dir") 2>/dev/null
# CI의 git은 Xcode git 기본값(credential.helper osxkeychain)을 읽지 않는다: 서비스 러너는 로그인 키체인에 닿지 못해 Mac에 창을 띄운다
export GIT_CONFIG_NOSYSTEM=1
exec perl -e '
  use Fcntl qw(:flock :mode O_RDONLY O_CREAT O_NOFOLLOW); $| = 1; $^F = 255;
  my ($dir, $n, $mode, $self) = (shift, shift, shift, shift);
  my $fix = "sudo $self setup";
  die "자리 수가 1 이상의 정수가 아니에요: $n\\n" unless $n =~ /^[1-9][0-9]*$/;
  if ($mode eq "setup") {
    die "setup은 root로 돌려요: $fix\\n" unless $> == 0;
    unlink $dir if -l $dir || (-e _ && !-d _);
    -d $dir or mkdir $dir, 0755 or die "$dir: $!\\n";
    # 폴더를 먼저 root 것으로 닫는다: 그 뒤로는 다른 사용자가 안의 이름을 바꾸거나 더하지 못한다
    lstat $dir; die "$dir: 폴더가 아니에요\\n" if -l _ || !-d _;
    chown 0, 0, $dir or die "$dir: $!\\n"; chmod 0755, $dir or die "$dir: $!\\n";
    for my $i (0 .. $n - 1) {
      my $f = "$dir/slot.$i"; my @s = lstat $f;
      if (@s && (-l _ || !-f _ || $s[3] != 1)) { system("rm", "-rf", "--", $f) == 0 or die "$f: 지우지 못했어요\\n" }
      sysopen(my $h, $f, O_RDONLY | O_CREAT | O_NOFOLLOW, 0444) or die "$f: $!\\n";
      chown 0, 0, $h or die "$f: $!\\n"; chmod 0444, $h or die "$f: $!\\n";
    }
    print "자리 $n개를 root 것으로 세웠어요: $dir\\n"; exit 0;
  }
  # 나나 root만 바꿀 수 있는 자리인가: 내 것이 넓게 열려 있으면 내가 닫고, 남의 것이 넓으면 쓰지 않는다
  my $guard = sub {
    my ($what, @s) = @_;
    die "$what: 자리 폴더·파일의 주인이 다른 사용자(uid $s[4])예요. 그 사용자가 바꿀 수 있어요: $fix\\n" unless $s[4] == 0 || $s[4] == $>;
    return 1 unless $s[2] & 022;
    die "$what: 다른 사용자가 바꿀 수 있어요(권한 " . sprintf("%04o", $s[2] & 07777) . "): $fix\\n" unless $s[4] == $>;
    0;
  };
  my @d = lstat $dir or die "$dir: $!\\n";
  die "$dir: 폴더가 아니에요(링크·파일): $fix\\n" if -l _ || !-d _;
  $guard->($dir, @d) or chmod 0755, $dir or die "$dir: $!\\n";
  my $um = umask 022;
  my @f = map {
    my $p = "$dir/slot.$_";
    sysopen(my $h, $p, O_RDONLY | O_CREAT | O_NOFOLLOW, 0444) or die "$p: $! (없는 자리를 만들지 못하면: $fix)\\n";
    my @s = stat $h; die "$p: 보통 파일이 아니에요: $fix\\n" unless -f _;
    $guard->($p, @s) or chmod 0444, $h or die "$p: $!\\n";
    $h } (0 .. $n - 1);
  umask $um; # 받은 명령에는 원래 umask를 넘긴다
  my $said = 0;
  my $wait = sub { print "이 Mac의 다른 일이 자리를 비우기를 기다려요\\n" unless $said++ };
  if ($mode eq "one") {
    SLOT: while (1) { for my $h (@f) { last SLOT if flock($h, LOCK_EX | LOCK_NB) } $wait->(); sleep 1 }
  } else {
    # 차례대로 잡아 all끼리 엇갈려 막히지 않는다(one은 기다리며 쥐고 있지 않는다)
    for my $h (@f) { next if flock($h, LOCK_EX | LOCK_NB); $wait->(); flock($h, LOCK_EX) or die $! }
  }
  # 받은 명령과 그 아래(xcodebuild가 여는 swift-frontend 여럿)를 낮은 우선순위로 돌린다: 자리는 같이 도는 명령 수만 막고
  # 명령 하나가 여는 병렬 컴파일은 막지 못해, 바쁠 때 세션 몫을 눌렀다(2026-12-24 14Z, 대화 3655d310675ae7fa5a3a). 한가할 때는 그대로 빠르다
  my $nice = $ENV{DNA_RUNNER_NICE} // ${NICE};
  die "DNA_RUNNER_NICE가 0~20의 정수가 아니에요: $nice\n" unless $nice =~ /^([0-9]|1[0-9]|20)$/;
  setpriority(0, 0, $nice) or die "우선순위를 낮추지 못했어요: $!\n" if $nice > getpriority(0, 0);
  exec @ARGV or die $!' "$dir" "$n" "$mode" "$0" "$@"
`;

const cacheScript = (ns: string, days: number) => `#!/bin/sh
${HEAD}
# Mac에 남는 캐시: GitHub 캐시처럼 받고 올리지 않고 이 Mac의 폴더에서 APFS 복제(cp -c, 바로 끝나고 자리를 거의 안 쓴다)로 꺼내고 넣는다.
# 쓰기: ${CACHE_FILE} restore <키> <경로> | save <키> <경로> | prune
#   restore: 있으면 꺼내고 hit=true(없으면 hit=false)를 GITHUB_OUTPUT에도 적는다. 꺼낸 것은 쓴 것으로 친다(정리에서 살아남는다)
#   save: 넣고 정리한다. prune: 이 저장소 캐시에서 ${days}일 동안 쓰지 않은 것을 지운다
# 키는 이 저장소(${ns}) 안에서만 쓴다. / 는 _ 로 바꾼다
set -eu
root="\${DNA_RUNNER_ROOT:-$HOME/.cache/dna-runner}/cache/${ns}"
mkdir -p "$root"
clone() { cp -Rc "$1" "$2" 2>/dev/null || cp -R "$1" "$2"; }
out() { echo "$1"; [ -n "\${GITHUB_OUTPUT:-}" ] && echo "$1" >> "$GITHUB_OUTPUT"; return 0; }
prune() { find "$root" -mindepth 1 -maxdepth 1 -mtime +${days} -exec rm -rf {} +; }
cmd="\${1:-}"; key=$(printf '%s' "\${2:-}" | tr / _); path="\${3:-}"
case "$cmd" in
  restore)
    [ -n "$key" ] && [ -n "$path" ] || { echo "쓰기: $0 restore <키> <경로>" >&2; exit 2; }
    if [ -e "$root/$key" ]; then
      rm -rf "$path"; mkdir -p "$(dirname "$path")"; clone "$root/$key" "$path"; touch "$root/$key"; out hit=true
    else out hit=false; fi ;;
  save)
    [ -n "$key" ] && [ -e "$path" ] || { echo "쓰기: $0 save <키> <있는 경로>" >&2; exit 2; }
    tmp="$root/.tmp.$$"; rm -rf "$tmp"; clone "$path" "$tmp"; rm -rf "$root/$key"; mv "$tmp" "$root/$key"; prune ;;
  prune) prune ;;
  *) echo "쓰기: $0 restore|save|prune" >&2; exit 2 ;;
esac
`;

// 러너 잡 훅(ACTIONS_RUNNER_HOOK_JOB_STARTED·COMPLETED)이 부른다: 취소된 잡의 xcodebuild는 러너의 고아 정리에서 빠져 살아남고,
// 같은 사용자의 다음 잡이 그 시뮬레이터에 막혔다(2026-12-06 iso-1, 대화 ed28b5b6f68d76e97aa1). 잡 앞뒤로 고아만 걷는다
const cleanScript = () => `#!/bin/sh
${HEAD}
# 러너 잡 훅: 앞 잡이 남긴 이 사용자의 xcodebuild·시뮬레이터를 걷는다. 러너 폴더의 .env에
#   ACTIONS_RUNNER_HOOK_JOB_STARTED=<이 파일>  ACTIONS_RUNNER_HOOK_JOB_COMPLETED=<이 파일>
# 고아 나무만 죽인다: 거슬러 올라가 러너(Runner.Worker·Listener)를 거치지 않고 launchd(pid 1)에 닿는 xcodebuild 등과
# 그 위의 셸까지(취소 뒤 xcodebuild를 띄운 셸이 함께 살아남아 부모가 pid 1이 아니었다, 2026-12-07 대화 ed28b5b6f68d76e97aa1 차례 7).
# 러너를 거치는 것(같은 사용자의 다른 러너가 돌리는 것)과 부모를 못 본 것은 건드리지 않는다.
# 고아를 걷었고 살아 있는 xcodebuild가 없을 때만 시뮬레이터를 모두 끈다(멀쩡한 잡 뒤엔 켜 둬 다음 잡이 다시 띄우지 않는다). 실패해도 잡을 막지 않는다(늘 0으로 끝난다)
# 러너는 .sh 훅을 bash -e -o pipefail로 돌린다: 이미 죽은 pid에 kill이 1을 돌려줘도 훅(곧 잡)이 실패하지 않게 여기서 -e를 끈다(대화 ed28b5b6f68d76e97aa1 차례 10)
set +e
names="\${DNA_RUNNER_ORPHANS:-xcodebuild|xctest|simctl|XCTRunner}"
pids=$(\${DNA_RUNNER_PS:-ps -o pid=,ppid=,comm= -u $(id -u)} 2>/dev/null | awk -v re="(^|/)($names)\\$" '
  { p = $1; pp[p] = $2; $1 = ""; $2 = ""; n = $0; sub(/^ +/, "", n); nm[p] = n }
  END {
    for (p in nm) {
      if (nm[p] !~ re) continue
      c = p; live = 0; top = 0; chain = ""
      for (k = 0; k < 64; k++) {
        if (nm[c] ~ /Runner\\.(Worker|Listener)$/) { live = 1; break }
        q = pp[c]
        if (q == 1) { top = 1; break }
        if (!(q in nm)) break
        chain = chain " " q; c = q
      }
      if (live || !top) continue
      kill[p] = 1; m = split(chain, a, " "); for (i = 1; i <= m; i++) kill[a[i]] = 1
    }
    for (p in kill) printf "%s ", p
  }')
if [ -n "$pids" ]; then
  echo "앞 잡이 남긴 프로세스를 걷어요: $pids"
  kill -TERM $pids 2>/dev/null
  for _ in 1 2 3 4 5 6; do kill -0 $pids 2>/dev/null || break; sleep 0.5; done
  kill -KILL $pids 2>/dev/null
  xcrun="\${DNA_RUNNER_XCRUN:-xcrun}"
  if command -v "$xcrun" >/dev/null 2>&1 && ! pgrep -u "$(id -u)" -x xcodebuild >/dev/null 2>&1; then
    "$xcrun" simctl shutdown all >/dev/null 2>&1
  fi
fi
exit 0
`;

export type RunnerFinding = { file: string; job: string; say: string };

/**
 * 워크플로 글에서 막을 잡(순수): GitHub macOS 러너(표시 없이), 시간 한도 없는 자체 러너 잡. YAML을 다 읽지 않고 jobs: 아래 두 칸 들여 쓴 이름을 잡으로 본다
 */
export function runnerFindings(file: string, text: string, label: string): RunnerFinding[] {
  const lines = text.split("\n");
  const start = lines.findIndex((l) => /^jobs:\s*$/.test(l));
  if (start < 0) return [];
  const jobs: { name: string; body: string[] }[] = [];
  for (const l of lines.slice(start + 1)) {
    if (/^\S/.test(l)) break;
    const m = /^ {2}([\w-]+):\s*$/.exec(l);
    if (m) jobs.push({ name: m[1]!, body: [] });
    else jobs.at(-1)?.body.push(l);
  }
  const out: RunnerFinding[] = [];
  for (const j of jobs) {
    const i = j.body.findIndex((l) => /^ {4}runs-on:/.test(l));
    if (i < 0) continue;
    const runsOn = j.body[i]!;
    const marked = runsOn.includes(HOSTED_MAC_MARK) || (j.body[i - 1] ?? "").includes(HOSTED_MAC_MARK);
    if (/\bmacos-/.test(runsOn) && !marked) out.push({ file, job: j.name, say: `GitHub macOS 러너(Linux의 10배): runs-on: [self-hosted, ${label}]로 옮기거나, 써야 하면 그 줄에 \`# ${HOSTED_MAC_MARK} <까닭>\`` });
    const labels = runsOn.replace(/#.*/, "").replace(/^ {4}runs-on:/, "").split(/[\s,[\]]+/);
    if (labels.includes(label) && !j.body.some((l) => /^ {4}timeout-minutes:/.test(l))) out.push({ file, job: j.name, say: "자체 러너 잡에 timeout-minutes가 없어요(멈추면 Mac 자리를 붙잡아요)" });
  }
  return out;
}

export const runnerModule: DnaModule = {
  id: "runner",
  enabled: (c) => !!c.runner?.mac,
  problems(c) {
    const m = c.runner!.mac;
    const out: string[] = [];
    if (!/^[\w-]+$/.test(m.label ?? "")) out.push("runner.mac.label은 글자·숫자·-·_ 로 된 러너 라벨이에요");
    if (m.slots !== undefined && !(Number.isInteger(m.slots) && m.slots >= 1)) out.push("runner.mac.slots는 1 이상의 정수예요");
    if (m.cacheDays !== undefined && !(Number.isInteger(m.cacheDays) && m.cacheDays >= 1)) out.push("runner.mac.cacheDays는 1 이상의 정수예요");
    return out;
  },
  contribute(c: DnaConfig): Contribution {
    const m = c.runner!.mac;
    const slots = m.slots ?? DEFAULT_SLOTS;
    const days = m.cacheDays ?? DEFAULT_CACHE_DAYS;
    const body = [
      `macOS가 필요한 잡은 GitHub macOS 러너(Linux의 10배) 대신 Mac 자체 러너에서 돌려요: \`runs-on: [self-hosted, ${m.label}]\`와 \`timeout-minutes\`. \`${DNA_CLI} check\`가 둘을 봐요.`,
      `- 무거운 명령(xcodebuild·시험)은 \`${SLOT_FILE} -- <명령>\`으로 감싸 Mac 전체 자리 ${slots}개를 나눠 써요(다른 저장소 러너와 함께).`,
      `- 러너 사용자(ghr*)가 여럿인 Mac은 관리자가 한 번 \`sudo ${SLOT_FILE} setup\`으로 자리를 root 것(폴더 0755·파일 0444)으로 세워요: 러너는 읽기로 열어 잡기만 하고, 병합 전 코드가 도는 사용자는 자리를 바꾸지 못해요. 다른 사용자가 바꿀 수 있는 자리는 쓰지 않고 실패해요.`,
      `- 캐시는 \`${CACHE_FILE} restore|save <키> <경로>\`로 Mac에 둬요(APFS 복제). ${days}일 쓰지 않은 것은 지워져요.`,
      `- 러너마다 러너 폴더의 \`.env\`에 \`ACTIONS_RUNNER_HOOK_JOB_STARTED\`·\`ACTIONS_RUNNER_HOOK_JOB_COMPLETED\`로 \`${CLEAN_FILE}\`을(러너 사용자가 읽는 자리에 둔 사본) 걸어요: 취소된 잡이 남긴 xcodebuild·시뮬레이터를 다음 잡 앞에 걷어요.`,
      `- GitHub macOS 러너를 꼭 써야 하면 runs-on 줄에 \`# ${HOSTED_MAC_MARK} <까닭>\`을 적어요.`,
    ].join("\n");
    return {
      edits: [
        { path: SLOT_FILE, by: "runner", what: "Mac 전체 자리 잠금", executable: true, next: () => slotScript(slots) },
        { path: CACHE_FILE, by: "runner", what: "Mac 캐시(APFS 복제·정리)", executable: true, next: () => cacheScript(c.project.name, days) },
        { path: CLEAN_FILE, by: "runner", what: "러너 잡 훅(앞 잡의 고아 xcodebuild·시뮬레이터 걷기)", executable: true, next: () => cleanScript() },
      ],
      // 러너 등록은 할 일로 띄우지 않는다: check는 러너가 있는지 볼 수 없어 등록한 뒤에도 늘 떴다(2026-11-06 소비 저장소 셋, 러너는 돌고 있었다).
      // 처음 한 번 하는 사람 손이라 README "사람 허락"에 두고, 등록하지 않으면 자체 러너 잡이 기다리기만 해 드러난다
      setup: { sections: [{ id: "runner", title: "Mac 자체 러너", body }] },
    };
  },
};
