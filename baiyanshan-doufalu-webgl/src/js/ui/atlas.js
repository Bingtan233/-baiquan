// 侠客六维图、头像卡与档案弹窗。
import { fighters } from '../data/fighters.js';
import { atlasAxes, atlasMetrics } from '../core/config.js';
import { profileInnerHTML } from '../data/profile-copy.js';
import { radar } from '../render/radar.js';
import { byId } from './dom.js';

function metricTable(host, group) {
  const values = group.map((fighter) => atlasAxes.map((axis) => ({ ...fighter, ...atlasMetrics[fighter.id] })[axis.key]));
  const names = group.map((fighter, i) => `<th scope="col" style="color:${fighter.color}"><span aria-hidden="true" class="atlas-key ${i === 1 ? 'dashed' : ''}"></span>${fighter.name}</th>`).join('');
  const rows = atlasAxes.map((axis, i) => `<tr><th scope="row">${axis.name}<small>${axis.unit}</small></th>${values.map((row) => `<td>${row[i]}</td>`).join('')}</tr>`).join('');
  host.innerHTML = `<table><thead><tr><th scope="col">维度</th>${names}</tr></thead><tbody>${rows}</tbody></table>`;
}

function decorateAtlasProfile(content, fighter) {
  const panel = document.createElement('section');
  panel.className = 'atlas-profile';
  panel.innerHTML = '<h3>六维图</h3><div class="atlas-profile-layout"><canvas aria-hidden="true"></canvas><div class="atlas-table"></div></div>';
  content.querySelector('.profile-top').after(panel);
  radar(panel.querySelector('canvas'), [fighter], { width: 520, height: 450 });
  metricTable(panel.querySelector('.atlas-table'), [fighter]);
}

export class AtlasUI {
  constructor(portraitStudio) {
    this.portraits = portraitStudio;
    this.dialog = byId('profile');
    this.content = byId('profile-content');
    this.left = byId('atlas-left');
    this.right = byId('atlas-right');
    this.compareCanvas = byId('atlas-comparison-canvas');
    this.metrics = byId('atlas-metrics');
    this._bind();
  }

  _bind() {
    for (const fighter of fighters) {
      for (const select of [this.left, this.right]) {
        const option = document.createElement('option');
        option.value = fighter.id;
        option.textContent = `${fighter.name} · ${fighter.school}`;
        select.append(option);
      }
    }
    this.left.value = 'heart';
    this.right.value = 'pear';
    const refresh = () => this.refreshComparison();
    this.left.addEventListener('change', refresh);
    this.right.addEventListener('change', refresh);
    this.refreshComparison();

    this.dialog.addEventListener('click', (event) => {
      if (event.target !== this.dialog) return;
      const bounds = this.dialog.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) {
        this.dialog.close();
      }
    });
  }

  buildRoster() {
    const grid = byId('roster-grid');
    grid.replaceChildren();
    for (const fighter of fighters) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'roster-button atlas-card';
      button.style.setProperty('--tint', fighter.color);
      button.setAttribute('aria-label', `打开${fighter.name}的六维图及侠客档案`);

      const medallion = document.createElement('span');
      medallion.className = 'portrait-medallion';
      const img = document.createElement('img');
      img.className = 'portrait-image';
      img.alt = '';
      img.decoding = 'async';
      img.draggable = false;
      img.src = this.portraits.urlFor(fighter);
      medallion.append(img);

      const copy = document.createElement('span');
      copy.className = 'roster-copy';
      const name = document.createElement('span');
      name.className = 'name';
      name.textContent = fighter.name;
      const school = document.createElement('span');
      school.className = 'school';
      school.textContent = `${fighter.school} · ${fighter.role}`;
      const alias = document.createElement('small');
      alias.textContent = fighter.alias;
      copy.append(name, school, alias);

      const plot = document.createElement('canvas');
      plot.className = 'atlas-mini';
      plot.setAttribute('aria-hidden', 'true');

      button.append(medallion, copy, plot);
      button.addEventListener('click', () => this.openProfile(fighter));
      grid.append(button);
      radar(plot, [fighter], { small: true, width: 355, height: 291 });
    }
  }

  refreshComparison() {
    const group = [this.left.value, this.right.value]
      .filter((value, i, all) => value && all.indexOf(value) === i)
      .map((id) => fighters.find((fighter) => fighter.id === id));
    radar(this.compareCanvas, group, { width: 560, height: 470 });
    metricTable(this.metrics, group);
  }

  openProfile(fighter) {
    this.content.style.setProperty('--tint', fighter.color);
    this.content.innerHTML = profileInnerHTML(fighter);
    const portrait = this.content.querySelector('.profile-orb');
    if (portrait) portrait.src = this.portraits.urlFor(fighter);
    decorateAtlasProfile(this.content, fighter);
    if (!this.dialog.open) this.dialog.showModal();
    this.dialog.scrollTop = 0;
  }
}
