const app = document.querySelector<HTMLElement>('#app')!;
const note = document.createElement('p');
note.textContent = 'No builds found on this page yet.';
app.replaceChildren(note);
