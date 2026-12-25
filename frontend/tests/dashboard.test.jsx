import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom/server.js';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import { Thermometer } from 'lucide-react';
import MetricCard from '../src/components/MetricCard';
import Login from '../src/features/auth/Login';
import auth, { loginStart, loginSuccess, loginFailure, logout } from '../src/features/auth/authSlice';
import api, { setAuthToken } from '../src/api/axios';

const session = { user: { id: 42, name: 'Test', role: 'controleur' }, token: 'test.session' };

function loginPage(action) {
  const store = configureStore({ reducer: { auth } });
  if (action) store.dispatch(action);
  return renderToStaticMarkup(
    <Provider store={store}><StaticRouter location="/login"><Login /></StaticRouter></Provider>
  );
}

test('la carte rend la température, son unité et la consigne', () => {
  const html = renderToStaticMarkup(
    <MetricCard label="Température" value="4,2 °C" hint="Plage 2–8 °C" tone="teal" icon={Thermometer} />
  );
  assert.match(html, /Température/);
  assert.match(html, /<strong>4,2 °C<\/strong>/);
  assert.match(html, /Plage 2–8 °C/);
});

test('la connexion demande un email et un mot de passe', () => {
  const html = loginPage();
  assert.match(html, /type="email"[^>]*required/);
  assert.match(html, /type="password"[^>]*required/);
  assert.match(html, /Se connecter/);
});

test('le bouton reste désactivé pendant la connexion', () => {
  assert.match(loginPage(loginStart()), /<button[^>]*disabled[^>]*>Connexion/);
});

test('une erreur de connexion est visible', () => {
  assert.match(loginPage(loginFailure('Identification refusée')), /Identification refusée/);
});

test('la session est enregistrée puis effacée à la déconnexion', () => {
  const state = auth(undefined, loginSuccess(session));
  assert.deepEqual(JSON.parse(localStorage.getItem('coldguard.auth')), session);
  const cleared = auth(state, logout());
  assert.equal(cleared.user, null);
  assert.equal(cleared.token, null);
  assert.equal(localStorage.getItem('coldguard.auth'), null);
});

test('une réponse 401 supprime le jeton et la session sans appel réseau', async () => {
  auth(undefined, loginSuccess(session));
  setAuthToken(session.token);
  assert.equal(api.defaults.headers.common.Authorization, 'Bearer test.session');
  const failure = { response: { status: 401 } };
  await assert.rejects(api.get('/fridges', { adapter: async () => { throw failure; } }), e => e === failure);
  assert.equal(api.defaults.headers.common.Authorization, undefined);
  assert.equal(localStorage.getItem('coldguard.auth'), null);
});
