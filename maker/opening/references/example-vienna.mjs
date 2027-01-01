// A finished, published-quality script. Copy its structure and rhythm, never its sentences.
const V = 'e4 e5 Nc3 Nf6 f4';
const A = V + ' exf4 e5';
const M = A + ' Ng8 Nf3 d6 d4 dxe5 Bb5+ c6 Bc4 exd4 O-O';
export const video = {
  slug: 'vienna-gambit', name: 'The Vienna Gambit', title: ['Vienna', 'Gambit'], side: 'w', main: V,
  recap: [
    { text: 'Push e5, send it home', pos: V, line: 'exf4 e5 Ng8' },
    { text: 'Nf3 before d4', line: 'Nf3 d6 d4' },
    { text: 'Bb5+, Bc4, then castle', line: 'dxe5 Bb5+ c6 Bc4 exd4 O-O' },
    { text: 'Against d5: fxe5, Nf3', pos: V, line: 'd5 fxe5 Nxe4 Nf3' },
  ],
  end: ['Three games.', 'Count the knights.'],
  thumb: { piece: 'bq', text: ['gone by', 'move 11'] },
  credits: 'Music: "Before Chill" by Yomoti and "Green Cascade" by Jobii (Epidemic Sound)',
  youtube: { title: 'How to play the Vienna Gambit (and win their queen by move 11)', description: "The Vienna Gambit, explained: the setup, the trap that wins Black's queen, and what to do when Black declines. Every position was checked with Stockfish.", tags: '#chess #viennagambit #chessopenings' },
};
export const chapters = [
{ id: 'hook', title: null, pos: M, text: `
White just left a *knight* hanging. / <mv dxc3> Black takes it, / and <mv Bxf7+><boom> two moves <mv Kxf7> later, / <mv Qxd8><boom> Black's queen is ~gone.~ /
<card> This is the *Vienna Gambit.* / It's aggressive, / it's easy to remember, / and unlike most gambits, / the engine doesn't hate it. /
In the next few minutes, you'll learn the *setup,* / the *trap,* / and what to do when Black ~knows better.~` },
{ id: 'setup', title: 'The setup', pos: '', text: `
Start with {!e4}. / Black answers {!e5}. / Normal chess so far. / Now, instead of the usual knight to {f3}, / play {!Nc3}. /
It looks quiet, / but it <ar c3 e4 g> guards {e4}, / and it keeps your <sq f2 g> *f-pawn* free to move. / Remember that pawn. /
Black usually plays {!Nf6}. / <clr> And here it comes. / {!f4!|pawn to F four}. / That's the *Vienna Gambit.* /
You're offering a pawn / to <ar e5 f4 r> drag Black's pawn out of the *center.* / And you're opening the <clr><col f g> *f-file,* / pointing straight at <sq f7 r> {f7}, / the ~weakest square~ near Black's king.` },
{ id: 'takes', title: 'Black takes the pawn', pos: V, text: `
Most people just take it. / {!exf4|E takes F four}. / And that's exactly what you want. / Push {!e5}. / The pawn <ar e5 f6 g> hits the knight, / so where can it go? /
<clr><sq d5 r><ar c3 d5 g> {d5}? Your knight takes it. / <sq e4 r><ar c3 e4 g> {e4}? Same knight. / <sq g4 r><sq h5 r><ar d1 h5 g> {g4} or {h5}? Your *queen* takes it. /
So the only safe square <clr> is {!Ng8|back on G eight}. / <sad g8> ~Home.~ / Four moves in, / and Black has *zero* pieces out. /
<pos ${A}> But can't Black just pin the pawn? / {!Qe7|Queen E seven}. / <ar e7 e1 r> If your pawn moves, your king is in check. / <clr> No problem. {!Qe2|Queen E two}. /
Now the pawn is *free* again, / so the knight <mv Ng8> goes home anyway. / Only this time, Black's queen is <sq e7 r><ar f8 e7 r> ~blocking~ their own bishop. / The engine already has you up about *three pawns.*` },
{ id: 'order', title: 'Knight first', pos: A + ' Ng8', text: `
Back to the main line. / You own the center, / so it's tempting to play {!d4} right away. / ~Don't.~ / {!Qh4+|Queen H four, check}, / <ar h4 e1 r> and your king is going for a walk. /
<pos ${A} Ng8> So first, {!Nf3}. / <sq h4 g><ar f3 h4 g> One move, and that check is *gone.* / Knight first, / *then* the pawn. /
<clr> Black's best try is {!d6}, / hitting your center. / And now you can play {!d4}.` },
{ id: 'trap', title: 'The trap', pos: A + ' Ng8 Nf3 d6 d4', text: `
Black takes. {!dxe5|D takes E five}. / ~Don't~ take back. / Give a check. {!Bb5+|Bishop B five}. / Black blocks with {!c6}, / and your bishop drops back to {!Bc4|C four}. /
Why the detour? / Two reasons. / That pawn on <sq c6 g><ar b8 c6 r> {c6} just took the best square from Black's *knight.* / And your bishop is now <clr><ar c4 f7 g> staring at {f7}. /
<clr> Black sees another free pawn, / {!exd4|E takes D four}, / and it's <ar d4 c3 r> attacking your knight. / *Ignore it.* / {!O-O|Castle}. / Yes, your knight is ~hanging.~ / But your king is *safe,* / and your rook just woke up. /
<clr> If Black gets greedy, {!dxc3|and takes the knight}, / your move. / Pause the video. / White to play and *win.* <quiz 5><boom> /
{!Bxf7+!|Bishop takes F seven, check}. / Here's the point. / <ar d1 d8 g> The queens are facing each other, / and the only thing guarding Black's queen / is the <ar e8 d8 r> ~king.~ /
<clr> So if the king takes, {!Kxf7|like this}, / <boom> {!Qxd8|you take the queen}. /
<pos ${M} dxc3 Bxf7+> What if the king steps up, / {!Ke7|to E seven}, / still <ar e7 d8 r> holding the queen? / There's a flashy queen check here. / Skip it. / <clr> Just play {!Re1+!|rook E one, check}. /
If the king <mv Kxf7> takes your bishop, / the <mv Qxd8><boom> queen falls. / <pos ${M} dxc3 Bxf7+ Ke7 Re1+> And if Black blocks, {!Be6|bishop E six}, / {!Rxe6+!|rook takes, check}. / Black has exactly ~one~ legal move: / <mv Kxf7> take the bishop. / And <mv Qxd8><boom> there goes the *queen.* /
<pos ${M}> Now, the honest part. / After you castle, / Black's best move is {!Nd7|knight D seven}, / just developing. / There's no instant win. / You play {!Ne4|knight E four}, / and your pieces come flying out. /
You're *three pawns down,* / and the engine ~still~ prefers White.` },
{ id: 'declined', title: 'Black says no', pos: V, text: `
So what if Black ~refuses~ the pawn? / A natural try is {!Nc6}. / Take it. {!fxe5|F takes E five}. / When the knight <mv Nxe5> takes back, / play {!d4}, / and <mv Ng6> kick it. / Then {!e5}, / and <mv Ng8> kick the other one. / <sad g8><sad g6> Two pawns, / *two knights* on the run. /
<pos ${V}> If it's {!d6}, / just play {!Nf3}, and develop. / You're a bit better, with an *easy* game. /
<pos ${V}> But the real test is {!d5}. / Learn this one. / It's what ~strong players~ will throw at you. / Take the *e-pawn,* not the d-pawn. {!fxe5|F takes E five}. / {!Nxe4|Knight takes E four}. / And now, {!Nf3}. /
It <ar f3 h4 g> stops the queen check again, / and it <ar f3 e5 g> guards your pawn. / <clr> Your plan is simple. / <ar d2 d4 g> Pawn to {d4}, / <ar f1 d3 g> bishop to {d3}, / *castle,* / and use the <clr><col f g> open f-file. /
<clr> And if Black pins you with {!Bg4|bishop G four}, / {!Qe2|queen E two} hits the knight. / Say they just develop. {!Nc6}. / {!Nxe4|Knight takes}, / <mv dxe4> pawn takes, / {!Qxe4|queen takes}. / You've won a *clean pawn.* /
With best play, this line is about ~equal.~ / But it's an equal position that *you* know, / and they probably don't.` },
{ id: 'recap', title: 'Lock it in', pos: '', recap: true, text: `
Let's lock it in. / <rc 1> *One.* If they take, push {e5}, / and send the knight home. / <rc 2> *Two.* Knight {f3} before pawn {d4}. / <rc 3> *Three.* Check on {b5}, drop to {c4}, and castle, / even if the knight hangs. / <rc 4> *Four.* If they play {d5}, take on {e5}, and develop. /
Try it in your next *three games,* / and count how many knights go home. / <end> Then tell me in the comments: / which opening should we break down ~next?~` },
];
