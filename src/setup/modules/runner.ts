/**
 * Mac 자체 러너: 잡이 끝나도 남는 Mac 하나를 여러 저장소의 러너가 나눠 쓴다. 저장소마다 다시 쓰지 않게 세 가지를 한 곳에서 낸다.
 * - .dna/runner/slot.sh: 무거운 명령(xcodebuild·시험)을 이 Mac의 무거운 일 문(조직 값 macDesk)에 줄 세운다. 세는 곳은 문 하나이고 여기는 손님이다. 문이 없는 조직에는 만들지 않는다
 * - .dna/runner/cache.sh: Mac에 남는 캐시(GitHub 캐시처럼 받고 올리지 않고 APFS 복제 cp -c로 꺼낸다). 쓰지 않은 지 오래된 것은 지운다(쌓이기만 하던 캐시, 2026-10-31)
 * - .dna/runner/job-clean.sh: 러너 잡 훅. 취소된 잡이 남긴 이 사용자의 고아 나무(xcodebuild와 그 위 셸)·시뮬레이터를 잡 앞뒤로 걷는다
 * - check: GitHub macOS 러너를 쓰는 잡과 시간 한도 없는 자체 러너 잡을 막는다(기억보다 검사)
 * 스크립트의 환경 변수(NEURON_RUNNER_*)와 캐시 폴더(~/.cache/neuron-runner)는 새 이름을 먼저 보고, 없으면 옛 이름(DNA_RUNNER_*·dna-runner)을 본다.
 * @until 2027-03-31 러너와 워크플로가 모두 새 이름을 쓰면 옛 이름 읽기를 걷는다
 * @intent rule:neuron.checks-guard@1 principle:code.one-implementation@1
 */
import { guideOf } from "../domain/origins";
import type { NeuronConfig } from "../domain/config";
import type { Contribution, NeuronModule } from "../domain/module";
import { NEURON_CLI } from "../../contracts/cli";
import { NEURON_STAMP } from "../domain/stamp";
import { DECLARATION_LABEL } from "../../contracts/declaration";
import { PLACE_DIR } from "../../contracts/place";
import { PRODUCT } from "../../contracts/neuron-package";
import { ORG } from "../../contracts/org";
import type { MacDesk } from "../../contracts/org-shape";

export const RUNNER_DIR = `${PLACE_DIR}/runner`;
export const SLOT_FILE = `${RUNNER_DIR}/slot.sh`;
export const CACHE_FILE = `${RUNNER_DIR}/cache.sh`;
export const CLEAN_FILE = `${RUNNER_DIR}/job-clean.sh`;
export const DEFAULT_CACHE_DAYS = 7;
/** slot.sh가 받은 명령에 주는 nice 값: 세션(0)보다 늦게 CPU를 받는다. NEURON_RUNNER_NICE로 바꾼다(0이면 그대로) */
export const NICE = 10;
/** 문에 닿지 못한 채 이만큼(초) 지나면 돌리지 않는다(2026-12-26 결정, 대화 69c8d52cfb40617a1fc1: 5분 다시 잇고 실패) */
export const LOST_SECONDS = 300;
/** 칸을 받지 못해 명령을 시작하지 않았다는 끝 코드(sysexits의 EX_TEMPFAIL): 받은 명령의 실패와 가른다 */
export const NOT_RUN = 75;
/** GitHub macOS 러너를 일부러 쓰는 잡: runs-on 줄이나 그 바로 위 줄에 이 표시와 까닭을 적는다 */
export const HOSTED_MAC_MARK = "neuron: hosted-mac";
/** 읽을 때 알아보는 표시: 이미 워크플로에 적힌 옛 이름도 받는다 */
const HOSTED_MAC_MARKS = [HOSTED_MAC_MARK, "dna: hosted-mac"];

const HEAD = `# ${PRODUCT}이 만든다` + NEURON_STAMP + ". 고치지 말고 " + DECLARATION_LABEL + "의 runner를 고쳐 `" + NEURON_CLI + " apply`";

// slot.sh의 줄 서는 부분(perl: macOS에 늘 있다. 러너 계정에는 node가 없을 수 있다). sh의 홑따옴표 안에 실리므로 홑따옴표를 쓰지 않는다
const DESK_PERL = String.raw`
  use strict; use warnings;
  use Errno; use IO::Socket::UNIX; use JSON::PP; use POSIX (); use Time::HiRes qw(sleep clock_gettime CLOCK_MONOTONIC);
  sub now_ { clock_gettime(CLOCK_MONOTONIC) } # 길이만 재므로 단조 시계: 맥 VM 러너의 벽시계는 뒤로 간다(2026-12-31, 기다린 길이가 -1168ms)
  my ($desk, $heldName, $stepName, $label, $mode) = splice @ARGV, 0, 5;
  sub say_ { print STDERR "무거운 일 문: $_[0]\n" }
  sub stop_ { say_("$_[0]. 명령을 시작하지 않았어요"); exit NOT_RUN }
  # 받은 명령과 그 아래(xcodebuild가 여는 swift-frontend 여럿)를 낮은 우선순위로 돌린다: 칸은 같이 도는 명령 수만 막고
  # 명령 하나가 여는 병렬 컴파일은 막지 못해, 바쁠 때 세션 몫을 눌렀다(2026-12-24 14Z, 대화 3655d310675ae7fa5a3a). 한가할 때는 그대로 빠르다
  my $nice = $ENV{NEURON_RUNNER_NICE} // $ENV{DNA_RUNNER_NICE} // NICE;
  stop_("NEURON_RUNNER_NICE가 0~20의 정수가 아니에요: $nice") unless $nice =~ /^([0-9]|1[0-9]|20)$/;
  sub nice_ { setpriority(0, 0, $nice) or stop_("우선순위를 낮추지 못했어요: $!") if $nice > getpriority(0, 0) }
  sub run_ {
    nice_();
    $ENV{$heldName} = 1; # 안에서 또 부른 slot.sh가 제 칸을 기다리지 않게
    { no warnings; exec @ARGV } print STDERR "$ARGV[0]: $!\n"; exit 127;
  }
  # 이미 칸을 쥔 일(러너 잡의 시작 훅, 칸을 받은 명령) 안이면 묻지 않는다
  run_() if $ENV{$heldName};
  # 러너가 칸 받는 감싸개를 주면 거기로 넘긴다: 러너 계정에는 slot 열쇠가 없다. 칸을 쥐었다는 표시는 칸을 받은 감싸개가 단다.
  # 이 스크립트가 아니라 받은 명령을 바로 넘겨, 문의 기록에 그 명령의 이름이 남는다
  if (my $step = $stepName && $ENV{$stepName}) {
    nice_();
    { no warnings; exec { $step } $step, "--", @ARGV } stop_("칸 받는 감싸개를 못 불렀어요: $step: $!");
  }

  my $who = getpwuid($<) // stop_("계정 이름을 몰라요(uid $<)");
  my $lost = $ENV{NEURON_RUNNER_DESK_LOST} // $ENV{DNA_RUNNER_DESK_LOST} // LOST; # 시험만 줄인다
  my $keyFile = "$desk/keys/slot-$who"; my $key = "";
  if (open(my $h, "<", $keyFile)) { $key = <$h> // ""; $key =~ s/\s+$//; close $h }
  stop_("열쇠를 못 읽었어요: $keyFile (이 계정이 이 Mac의 손님으로 세워져야 해요)") unless $key =~ /^[0-9a-f]{64}$/;
  my ($rnd, $raw); open($rnd, "<", "/dev/urandom") && read($rnd, $raw, 8) == 8 or stop_("난수를 못 읽었어요: $!"); close $rnd;
  my %ask = (kind => "slot", who => $who, label => $label, run => { id => unpack("H*", $raw), pid => $$ + 0 });
  $ask{all} = JSON::PP::true if $mode eq "all"; # 이 Mac을 혼자 쓰겠다는 부탁. 무게는 문이 정한다

  # 문에 이어 한 번 묻는다. 연결을 연 채 두고, 답은 line_이 한 줄씩 읽는다. HTTP/1.0이라 답이 조각(chunked)으로 싸이지 않는다
  sub dial_ {
    my $s = eval { local $SIG{ALRM} = sub { die "늦음\n" }; alarm 5;
      my $c = IO::Socket::UNIX->new(Type => SOCK_STREAM, Peer => "$desk/run/desk.sock"); alarm 0; $c };
    alarm 0; return undef unless $s;
    my $body = encode_json({ %ask, @_ });
    my $req = "POST /hold HTTP/1.0\r\nhost: desk\r\nauthorization: Bearer $key\r\ncontent-type: application/json\r\ncontent-length: " . length($body) . "\r\n\r\n$body";
    local $SIG{PIPE} = "IGNORE";
    my $n = syswrite($s, $req); return undef unless defined $n && $n == length $req;
    return { s => $s, buf => "", code => 0, end => 0 };
  }
  # 답의 한 줄(JSON)을 $wait초까지 기다린다. 없으면 undef이고, 끊겼으면 end가 선다. 머리에서는 상태만 읽는다
  sub line_ { my ($c, $wait) = @_;
    my $until = now_() + $wait;
    while (1) {
      while ($c->{buf} =~ s/^([^\n]*)\n//) {
        my $l = $1;
        if ($l =~ m{^HTTP/\S+ (\d+)}) { $c->{code} = $1 + 0; next }
        next unless $l =~ /^\{/;
        my $j = eval { decode_json($l) }; return $j if ref $j eq "HASH";
      }
      my $left = $until - now_(); return undef if $c->{end} || $left <= 0;
      vec(my $r = "", fileno $c->{s}, 1) = 1;
      my $n = select($r, undef, undef, $left);
      next if $n < 0; return undef if $n == 0;
      next if sysread($c->{s}, $c->{buf}, 4096, length $c->{buf});
      $c->{end} = 1; $c->{buf} .= "\n"; # 줄바꿈 없이 끝난 마지막 줄(거절의 까닭)도 읽는다
    }
  }
  # 다시 물어도 같은 거절인가(400·401·409). 429는 이 계정의 상한이라 곧 풀린다
  sub refused_ { $_[0]{code} >= 400 && $_[0]{code} < 500 && $_[0]{code} != 429 }

  # 칸은 연결이 쥔다. 이 프로세스는 곧 받은 명령이 되므로(pid·끝 코드·신호가 그대로) 연결은 지키미가 쥐고, 명령이 끝나면 닫는다.
  # 지키미는 받은 명령의 자식이 아니다(두 번 fork): 모든 자식을 기다리는 명령(xargs 등)이 지키미를 기다려 스스로 막히지 않게
  sub guard_ { my ($c) = @_;
    my $p = $$; my $got = now_();
    my $kid = fork // stop_("지키미를 못 띄웠어요: $!");
    if ($kid) { waitpid($kid, 0); stop_("지키미를 못 띄웠어요") if $?; return }
    POSIX::setsid();
    my $g = fork; POSIX::_exit(defined $g ? 0 : 1) if !defined $g || $g;
    $SIG{$_} = "IGNORE" for qw(INT TERM HUP QUIT PIPE); chdir "/";
    # 부른 쪽이 출력이 닫히기를 기다리지 않게 놓는다
    open(STDIN, "<", "/dev/null"); open(STDOUT, ">", "/dev/null"); open(STDERR, ">", "/dev/null");
    my ($pause, $next) = (1, 0);
    while (kill(0, $p) || $!{EPERM}) {
      if (!$c) { # 끊겼다(문이 다시 뜸): 이미 도는 일이라고 알려 다시 세어지게 한다
        if (now_() < $next) { sleep 0.2; next }
        $c = dial_(running => JSON::PP::true, forMs => int((now_() - $got) * 1000)) and next;
      } else {
        my $j = line_($c, 0.2);
        if ($j) { $pause = 1 if $j->{go}; POSIX::_exit(0) if defined $j->{stop}; next }
        next unless $c->{end};
        POSIX::_exit(0) if refused_($c);
        undef $c;
      }
      $next = now_() + $pause; $pause = $pause * 2 > 10 ? 10 : $pause * 2;
    }
    POSIX::_exit(0);
  }

  my $came = now_();
  my ($since, $pause, $told) = ($came, 1, 0); # since: 문에 못 닿기 시작한 때. 문에 닿아 줄 선 동안은 세지 않는다
  while (1) {
    my $for = int((now_() - $came) * 1000);
    my $c = dial_($told ? (forMs => $for) : ());
    my ($first, $heard, $why, $again) = (now_() + 10, 0, "까닭 없음", 0);
    while ($c) {
      my $j = line_($c, $heard ? 3600 : $first - now_());
      if (!$j) { next if $heard && !$c->{end}; last }
      if (defined $j->{go}) {
        stop_("모르는 답이에요(go)") unless $j->{go} =~ /^(run|forced)$/;
        my $s = int(($j->{waitedMs} // 0) / 1000);
        say_($j->{go} eq "forced" ? "기다림 한도를 넘겨 칸 수를 넘어 시작해요($s초 기다림)" : "$s초 기다린 뒤 시작해요") if $told || $j->{go} eq "forced";
        guard_($c); run_();
      }
      if (defined $j->{stop}) { my $t = ref $j->{stop} ? encode_json($j->{stop}) : $j->{stop}; utf8::encode($t) if utf8::is_utf8($t); stop_("문이 멈추라고 했어요: $t") }
      if (defined $j->{again}) { $again = 1; last } # 문이 이 pid를 아직 못 봤다: 같은 id로 다시 묻는다(못 닿은 것처럼 한도까지만)
      if (defined $j->{error}) { $why = ref $j->{error} ? encode_json($j->{error}) : $j->{error}; utf8::encode($why) if utf8::is_utf8($why); last }
      if ($j->{wait} || $j->{heavy}) {
        ($heard, $since, $pause) = (1, undef, 1);
        my $n = ref $j->{wait} eq "HASH" ? $j->{wait}{ahead} : undef;
        say_("이 Mac의 다른 무거운 일이 끝나기를 기다려요" . (defined $n ? "(앞에 $n개)" : "")) unless $told++;
      }
    }
    if ($c && refused_($c)) { stop_($c->{code} == 401 ? "열쇠가 틀려요(HTTP 401)" : "거절했어요: $why (HTTP $c->{code})") }
    if ($c && $c->{code} == 429) { # 문에 닿은 것이라 못 닿은 시간으로 세지 않는다
      say_("이 계정의 앞 일이 끝나기를 기다려요") unless $told++;
      undef $since; undef $c; sleep 5; next;
    }
    undef $c; $since //= now_();
    stop_(($again ? "문이 이 명령(pid $$)을 보지 못했어요" : "못 닿았어요") . ". $lost초 동안 다시 이었지만 칸을 못 받았어요") if now_() - $since >= $lost;
    sleep $pause; $pause = $pause * 2 > 10 ? 10 : $pause * 2;
  }
`.replace(/\bNOT_RUN\b/, () => String(NOT_RUN)).replace("// NICE;", () => `// ${NICE};`).replace("// LOST;", () => `// ${LOST_SECONDS};`);

const slotScript = (desk: MacDesk, project: string) => `#!/bin/sh
${HEAD}
# 무거운 명령(xcodebuild·시험)을 이 Mac의 무거운 일 문 하나에 줄 세워 돌린다. 몇 개가 함께 도는지는 문이 정한다: 여기서 따로 세지 않는다(문 하나로 모으기, 2026-12-26).
# 쓰기: ${SLOT_FILE} [one|all] -- 명령...   one(기본)은 보통 무게, all은 이 Mac을 혼자 쓴다고 문에 알린다(무게는 문이 정한다)
# 칸을 받으면 명령을 낮은 우선순위(nice ${NICE}, NEURON_RUNNER_NICE로 바꿈)로 돌리고, 명령이 끝나거나 죽으면 칸이 풀린다.
# ${desk.held}이 있으면 이미 칸을 쥔 일 안이라 묻지 않고 바로 돌린다.${desk.step ? ` ${desk.step}(러너가 주는 감싸개의 경로)이 있으면 그 감싸개로 칸을 받는다(all도 보통 무게).` : ""} 문에 ${LOST_SECONDS / 60}분 못 닿으면 돌리지 않고 까닭을 남기며 ${NOT_RUN}로 끝난다
mode=one
if [ "$1" = one ] || [ "$1" = all ]; then mode=$1; shift; fi
[ "$1" = -- ] && shift
[ $# -gt 0 ] || { echo "쓰기: $0 [one|all] -- 명령..." >&2; exit 2; }
# CI의 git은 Xcode git 기본값(credential.helper osxkeychain)을 읽지 않는다: 서비스 러너는 로그인 키체인에 닿지 못해 Mac에 창을 띄운다
export GIT_CONFIG_NOSYSTEM=1
label=$(printf '%s' "${project}:$(basename -- "\${1%% *}")" | LC_ALL=C tr -c 'A-Za-z0-9._:@-' - | cut -c1-64)
exec perl -e '${DESK_PERL}' "\${NEURON_RUNNER_DESK:-\${DNA_RUNNER_DESK:-${desk.dir}}}" ${desk.held} "${desk.step ?? ""}" "$label" "$mode" "$@"
`;

const cacheScript = (ns: string, days: number) => `#!/bin/sh
${HEAD}
# Mac에 남는 캐시: GitHub 캐시처럼 받고 올리지 않고 이 Mac의 폴더에서 APFS 복제(cp -c, 바로 끝나고 자리를 거의 안 쓴다)로 꺼내고 넣는다.
# 쓰기: ${CACHE_FILE} restore <키> <경로> | save <키> <경로> | prune
#   restore: 있으면 꺼내고 hit=true(없으면 hit=false)를 GITHUB_OUTPUT에도 적는다. 꺼낸 것은 쓴 것으로 친다(정리에서 살아남는다)
#   save: 넣고 정리한다. prune: 이 저장소 캐시에서 ${days}일 동안 쓰지 않은 것을 지운다
# 키는 이 저장소(${ns}) 안에서만 쓴다. / 는 _ 로 바꾼다
set -eu
home="$HOME/.cache/neuron-runner"; [ -d "$home" ] || [ ! -d "$HOME/.cache/dna-runner" ] || home="$HOME/.cache/dna-runner"
root="\${NEURON_RUNNER_ROOT:-\${DNA_RUNNER_ROOT:-$home}}/cache/${ns}"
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
names="\${NEURON_RUNNER_ORPHANS:-\${DNA_RUNNER_ORPHANS:-xcodebuild|xctest|simctl|XCTRunner}}"
pids=$(\${NEURON_RUNNER_PS:-\${DNA_RUNNER_PS:-ps -o pid=,ppid=,comm= -u $(id -u)}} 2>/dev/null | awk -v re="(^|/)($names)\\$" '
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
  xcrun="\${NEURON_RUNNER_XCRUN:-\${DNA_RUNNER_XCRUN:-xcrun}}"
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
    const marked = HOSTED_MAC_MARKS.some((m) => runsOn.includes(m) || (j.body[i - 1] ?? "").includes(m));
    if (/\bmacos-/.test(runsOn) && !marked) out.push({ file, job: j.name, say: `GitHub macOS 러너(Linux의 10배): runs-on: [self-hosted, ${label}]로 옮기거나, 써야 하면 그 줄에 \`# ${HOSTED_MAC_MARK} <까닭>\`` });
    const labels = runsOn.replace(/#.*/, "").replace(/^ {4}runs-on:/, "").split(/[\s,[\]]+/);
    if (labels.includes(label) && !j.body.some((l) => /^ {4}timeout-minutes:/.test(l))) out.push({ file, job: j.name, say: "자체 러너 잡에 timeout-minutes가 없어요(멈추면 Mac 자리를 붙잡아요)" });
  }
  return out;
}

export const runnerModule: NeuronModule = {
  id: "runner",
  enabled: (c) => !!c.runner?.mac,
  problems(c) {
    const m = c.runner!.mac;
    const out: string[] = [];
    if (!/^[\w-]+$/.test(m.label ?? "")) out.push("runner.mac.label은 글자·숫자·-·_ 로 된 러너 라벨이에요");
    if (m.cacheDays !== undefined && !(Number.isInteger(m.cacheDays) && m.cacheDays >= 1)) out.push("runner.mac.cacheDays는 1 이상의 정수예요");
    return out;
  },
  contribute(c: NeuronConfig): Contribution {
    const m = c.runner!.mac;
    const desk = ORG.macDesk;
    const days = m.cacheDays ?? DEFAULT_CACHE_DAYS;
    const body = [
      `macOS가 필요한 잡은 GitHub macOS 러너(Linux의 10배) 대신 Mac 자체 러너에서 돌려요: \`runs-on: [self-hosted, ${m.label}]\`와 \`timeout-minutes\`. \`${NEURON_CLI} check\`가 둘을 봐요.`,
      ...(desk ? [`- 무거운 명령(xcodebuild·시험)은 \`${SLOT_FILE} -- <명령>\`으로 감싸 이 Mac의 무거운 일 문에 줄 세워요: 세션·다른 저장소 러너와 한 줄이에요. 끝 코드 ${NOT_RUN}는 칸을 못 받아 시작하지 않은 것이에요(까닭은 stderr).`] : []),
      `- 캐시는 \`${CACHE_FILE} restore|save <키> <경로>\`로 Mac에 둬요(APFS 복제). ${days}일 쓰지 않은 것은 지워져요.`,
      `- 러너마다 러너 폴더의 \`.env\`에 \`ACTIONS_RUNNER_HOOK_JOB_STARTED\`·\`ACTIONS_RUNNER_HOOK_JOB_COMPLETED\`로 \`${CLEAN_FILE}\`을(러너 사용자가 읽는 자리에 둔 사본) 걸어요: 취소된 잡이 남긴 xcodebuild·시뮬레이터를 다음 잡 앞에 걷어요.`,
      `- GitHub macOS 러너를 꼭 써야 하면 runs-on 줄에 \`# ${HOSTED_MAC_MARK} <까닭>\`을 적어요.`,
    ].join("\n");
    return {
      edits: [
        // 문이 없는 조직이면 앞 판이 만든 것(제 칸을 따로 세던 것)을 걷는다
        desk
          ? { path: SLOT_FILE, by: "runner", what: "무거운 일 문에 줄 서기", executable: true, next: () => slotScript(desk, c.project.name) }
          : { path: SLOT_FILE, by: "runner", what: "무거운 일 문이 없어 걷음(제 칸을 따로 세던 앞 판의 것)", remove: true, next: () => "" },
        { path: CACHE_FILE, by: "runner", what: "Mac 캐시(APFS 복제·정리)", executable: true, next: () => cacheScript(c.project.name, days) },
        { path: CLEAN_FILE, by: "runner", what: "러너 잡 훅(앞 잡의 고아 xcodebuild·시뮬레이터 걷기)", executable: true, next: () => cleanScript() },
      ],
      ...(m.slots === undefined ? {} : { needs: [{ by: "runner", who: "agent" as const, say: `${DECLARATION_LABEL}의 runner.mac.slots는 이제 읽지 않아요: 몇 개가 함께 도는지는 Mac의 무거운 일 문이 정해요. 그 칸을 빼요` }] }),
      // 러너 등록은 할 일로 띄우지 않는다: check는 러너가 있는지 볼 수 없어 등록한 뒤에도 늘 떴다(2026-11-06 소비 저장소 셋, 러너는 돌고 있었다).
      // 처음 한 번 하는 사람 손이라 README "사람 허락"에 두고, 등록하지 않으면 자체 러너 잡이 기다리기만 해 드러난다
      setup: { sections: [{ id: "runner", title: "Mac 자체 러너", from: guideOf("runner", "Mac 자체 러너"), body }] },
    };
  },
};
