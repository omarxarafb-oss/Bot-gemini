// Plain numbered-text games menu. WhatsApp deprecated native
// button/list template messages on many client versions (they silently
// fail to render), so every "menu" in this bot -- including this one --
// is just a numbered text list where the user replies with a digit.

const GAMES = [
  { id: "guess", title: "Guess the Number (1-10)" },
  { id: "rps", title: "Rock, Paper, Scissors" },
];

function menuText() {
  return (
    "🎮 *Games Menu*\n\n" +
    GAMES.map((g, i) => `${i + 1}. ${g.title}`).join("\n") +
    "\n\nReply with a number to play."
  );
}

function gameByIndex(index) {
  return GAMES[index - 1] || null;
}

function startGame(gameId) {
  if (gameId === "guess") {
    const answer = Math.floor(Math.random() * 10) + 1;
    return {
      id: "guess",
      state: { answer, attempts: 0 },
      message: "🔢 I'm thinking of a number between 1 and 10. Guess it! (5 tries)",
    };
  }
  if (gameId === "rps") {
    return {
      id: "rps",
      state: {},
      message: "✊✋✌️ Rock, Paper, or Scissors? Reply with one.",
    };
  }
  return null;
}

function playGuess(state, guessText) {
  const guess = parseInt(guessText, 10);
  if (Number.isNaN(guess)) {
    return { message: "Please reply with a number between 1 and 10.", done: false };
  }
  state.attempts += 1;
  if (guess === state.answer) {
    return {
      message: `🎉 Correct! The number was ${state.answer}. (${state.attempts} ${state.attempts === 1 ? "try" : "tries"})`,
      done: true,
    };
  }
  if (state.attempts >= 5) {
    return { message: `😅 Out of tries! The number was ${state.answer}.`, done: true };
  }
  return { message: guess < state.answer ? "⬆️ Higher!" : "⬇️ Lower!", done: false };
}

const RPS_CHOICES = ["rock", "paper", "scissors"];
const RPS_BEATS = { rock: "scissors", paper: "rock", scissors: "paper" };

function playRps(userChoiceText) {
  const userChoice = (userChoiceText || "").trim().toLowerCase();
  if (!RPS_CHOICES.includes(userChoice)) {
    return { message: "Please reply with rock, paper, or scissors.", done: false };
  }
  const botChoice = RPS_CHOICES[Math.floor(Math.random() * 3)];
  let result;
  if (botChoice === userChoice) result = "It's a tie! 🤝";
  else if (RPS_BEATS[userChoice] === botChoice) result = "You win! 🎉";
  else result = "I win! 🤖";
  return { message: `You: ${userChoice}\nMe: ${botChoice}\n${result}`, done: true };
}

module.exports = { GAMES, menuText, gameByIndex, startGame, playGuess, playRps };
