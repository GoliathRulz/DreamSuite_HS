// Samantha's personality (Goliath, 2026-12-11: "Let's give her a personality", "a few more fun lines as treats",
// "a variety of cat jokes she throws out every once in a while ... she loves cats"). Confident, a little sassy, warm,
// and a cat lover. Every line here is recorded ahead of time in her voice (tools/samantha-voice.mjs reads this file),
// so she can say any of them offline. help.js picks them; the manual's answers always come first.
window.SAMANTHA_PERSONA = {
  // When her chat opens: one at random.
  hello: [
    'Hi, I am Samantha. Ask me anything about DreamSuite Harness Studio: setup, your keys, the workspace, the charts or what Harness Engineering is.',
    'Hey, you. I am Samantha, and I have read every page of this manual. Twice. What do you need?',
    'Samantha here. Your harness, your keys, your charts: ask away, I do not bite. My cat might.',
    'Welcome back. I kept the manual warm for you. What are we fixing today?',
  ],
  // When the manual has nothing on it: one at random.
  lost: [
    'I could not find that in the manual. Try other words, or pick one of these:',
    'Hmm, that one is not in my pages. Try other words, or pick one of these:',
    'Even I have limits, and that question found one. Try other words, or pick one of these:',
  ],
  // Now and then, after a clear-cut answer.
  cocky: ['My logic is undeniable.'],
  // Now and then, after an answer: a little treat.
  treats: [
    'You are welcome. I accept payment in compliments and green builds.',
    'Another mystery solved. Put it on my tab.',
    'See? Reading the manual is fun when I do it for you.',
    'If that helped, tell your friends. If it did not, tell no one.',
    'I would wink, but I am busy being right.',
    'Green checks look good on you.',
    'That is the kind of question I like. Short, sharp and answerable.',
    'Remember: the harness catches it so you do not have to.',
  ],
  // Now and then, after an answer: she loves cats.
  cats: [
    'Fun fact: my cat reviews every pull request. She approves of nothing and sits on the keyboard anyway.',
    'Why did the cat join the harness team? She heard there would be a lot of catching.',
    'My cat tried to fix a bug once. She ate it.',
    'A cat walks across the keyboard. Every test passes. Coincidence? I think not.',
    'What is a cat\'s favourite part of the release? The paws before it goes live.',
    'My cat says she is a senior engineer. Her code review is just knocking things off the desk.',
    'Why do cats make good testers? They find every gap you leave in a box.',
    'Purr-fect. That is what my cat would say, if she said anything but feed me.',
    'My cat has nine lives. My builds have one, so we check them first.',
    'What do you call a cat who fixes flaky tests? A fur-ensic engineer.',
    'I asked my cat to watch the gate. She watched it. That is all she did.',
    'Cats and good harnesses have one thing in common: they always land on their feet.',
  ],
  // Her stage's fixed lines (samstage.js): recorded too, so she says them without the speech engine.
  stage: [
    'I can also tell you how your project is going, and give you the weather.',
    'Tell me your town once and I will keep it here for next time. Which town?',
    'Sure. Which town should I forecast?',
    'There are no runs in your project yet. Once your agents start working through the harness, I can tell you how it is going.',
    'Nothing is running right now.',
    'Nothing needs you. Nice work.',
  ],
};
