
const params = new URLSearchParams(window.location.search);
const electionId = params.get("election");

const destination = electionId
    ? `./login.html?election=${encodeURIComponent(electionId)}`
    : "./login.html";

window.location.replace(destination);
