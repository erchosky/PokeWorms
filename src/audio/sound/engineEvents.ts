import { WeaponId } from '../../data/weapons';
import { EngineEvent } from '../../engine/types';
import { narratorEngine } from '../NarratorEngine';
import type { SoundEngine } from '../SoundEngine';
import * as synthSys from './synthEffects';

export function handleEngineEvent(audioEngine: SoundEngine, event: EngineEvent): void {
  if (audioEngine.sfxVolume <= 0.01) return;
  const wx = event.x;
  switch (event.type) {
    case 'explosion': {
      const r = event.radius ?? 45;
      const sizeVariants =
        r >= 68
          ? ['explosion_large', 'explosion_large_b']
          : r >= 42
            ? ['explosion_medium', 'explosion_medium_b']
            : ['explosion_small', 'explosion_small_b'];
      const elemWav =
        event.weaponId === 'draco_meteor'
          ? 'weapon_draco_impact'
          : event.weaponId === 'seed_bomb'
            ? 'weapon_seed_impact'
            : event.weaponId === 'super_pokeball'
              ? 'pokeball_open'
              : event.attackType === 'fire'
                ? 'explosion_fire'
                : event.attackType === 'water'
                  ? 'explosion_water'
                  : event.attackType === 'grass'
                    ? 'explosion_grass'
                    : event.attackType === 'electric'
                      ? 'explosion_electric'
                      : event.attackType === 'ghost'
                        ? 'explosion_shadow'
                        : event.attackType === 'rock'
                          ? 'explosion_rock'
                          : null;
      const playedBase = audioEngine.tryPlayVariantWav(sizeVariants, {
        gain: r >= 68 ? 0.85 : 0.72,
        jitter: 0.08,
        worldX: wx,
      });
      if (!playedBase) {
        synthSys.playExplosion(audioEngine, r);
      }
      if (elemWav) {
        audioEngine.playWav(elemWav, { gain: 0.62, jitter: 0.06, worldX: wx, minGapMs: 60 });
      }
      if (r >= 48) {
        audioEngine.playWav('explosion_debris', { gain: 0.42, jitter: 0.1, worldX: wx, minGapMs: 90 });
      }
      if (r >= 72) {
        audioEngine.playWav('explosion_bass', { gain: 0.55, jitter: 0.04, worldX: wx, minGapMs: 120 });
      }
      break;
    }
    case 'fire_weapon': {
      const wid = event.weaponId ?? 'flamethrower';
      const wavMap: Partial<Record<WeaponId, string>> = {
        flamethrower: 'ability_fire',
        hydro_pump: 'ability_water',
        seed_bomb: 'weapon_seed_fire',
        sludge_bomb: 'ability_poison',
        shadow_ball: 'ability_ghost',
        draco_meteor: 'weapon_draco_fire',
        thunder: 'weapon_airstrike',
        rolling_voltorb: 'weapon_voltorb_roll',
        iron_tail: 'weapon_irontail_swing',
        dig: 'weapon_dig_burrow',
        vine_whip: 'weapon_rope',
        teleport: 'weapon_teleport',
        rain_dance: 'weapon_rain_dance',
        sunny_day: 'weapon_sunny_day',
        rock_girder: 'weapon_girder_place',
        hyper_beam: 'weapon_hyperbeam_fire',
        super_pokeball: 'pokeball_throw',
        protect: 'shield_activate',
        heal_pulse: 'healing',
      };
      const wav = wavMap[wid] ?? 'weapon_bazooka';
      if (!audioEngine.tryPlayWav(wav, { gain: 0.72, jitter: 0.07, worldX: wx })) {
        synthSys.playWeaponFire(audioEngine, wid);
      }
      break;
    }
    case 'damage': {
      const dmg = event.value ?? 15;
      if (event.effectiveness === 'super') {
        audioEngine.playWav('impact_critical', { gain: 0.74, jitter: 0.05, worldX: wx, minGapMs: 80 });
        narratorEngine.play('super_effective');
      } else if (event.effectiveness === 'weak' || event.effectiveness === 'immune') {
        audioEngine.playWav('impact_ricochet', { gain: 0.52, jitter: 0.08, worldX: wx, minGapMs: 100 });
        narratorEngine.play('not_effective');
      }
      if (dmg >= 38) {
        audioEngine.playWav('voice_hurt_heavy', { gain: 0.6, jitter: 0.08, worldX: wx, minGapMs: 140 });
      } else if (dmg >= 18) {
        audioEngine.playVariantWav(['voice_hurt_medium', 'voice_hurt_medium_b'], {
          gain: 0.5,
          jitter: 0.08,
          worldX: wx,
          minGapMs: 140,
        });
      } else if (dmg > 0) {
        audioEngine.playVariantWav(['voice_hurt_light', 'voice_hurt_light_b'], {
          gain: 0.42,
          jitter: 0.1,
          worldX: wx,
          minGapMs: 140,
        });
      }
      break;
    }
    case 'bounce':
      if (
        !audioEngine.tryPlayVariantWav(['grenade_bounce', 'grenade_bounce_b'], {
          gain: 0.48,
          jitter: 0.12,
          worldX: wx,
        })
      ) {
        synthSys.playBounce(audioEngine);
      }
      break;
    case 'jump':
      if (!audioEngine.tryPlayWav('character_jump', { gain: 0.52, jitter: 0.1, worldX: wx })) {
        synthSys.playJump(audioEngine);
      }
      break;
    case 'splash': {
      const isLava = Boolean(event.isLava);
      const splashWav = isLava ? 'impact_lava' : 'impact_water';
      if (!audioEngine.tryPlayWav(splashWav, { gain: 0.78, jitter: 0.08, worldX: wx })) {
        synthSys.playSplash(audioEngine, isLava, (event.intensity ?? 1) > 1.1);
      }
      if ((event.intensity ?? 1) > 1.05) {
        audioEngine.playWav(isLava ? 'voice_lava' : 'voice_water', {
          gain: 0.54,
          jitter: 0.1,
          worldX: wx,
          minGapMs: 250,
        });
        narratorEngine.play(isLava ? 'lava' : 'drown');
      }
      break;
    }
    case 'holy_choir':
      audioEngine.playWav('pokeball_shake', { gain: 0.65, jitter: 0.02, worldX: wx });
      synthSys.playHolyChoir(audioEngine);
      break;
    case 'countdown_tick':
      if (!audioEngine.tryPlayWav('final_seconds', { gain: 0.55, jitter: 0.02, minGapMs: 200 })) {
        synthSys.playCountdownBeep(audioEngine, event.value ?? 3);
      }
      if (event.value === 5) narratorEngine.play('countdown');
      break;
    case 'crate_drop':
      audioEngine.playWav('crate_spawn', { gain: 0.52, jitter: 0.04, worldX: wx, minGapMs: 200 });
      audioEngine.playWav('crate_parachute', { gain: 0.4, jitter: 0.05, worldX: wx, minGapMs: 200 });
      narratorEngine.play('crate');
      break;
    case 'crate_land':
      audioEngine.playWav('crate_land', { gain: 0.46, jitter: 0.08, worldX: wx, minGapMs: 120 });
      break;
    case 'crate_pickup': {
      const kind = event.crateKind;
      const crateWav =
        kind === 'medkit' || kind === 'berry'
          ? 'health_pickup'
          : kind === 'ammo'
            ? 'ammo_pickup'
            : kind === 'rare_weapon'
              ? 'rarity_epic'
              : kind === 'held_item'
                ? 'powerup_pickup'
                : 'crate_open';
      if (!audioEngine.tryPlayWav(crateWav, { gain: 0.65, jitter: 0.05, worldX: wx })) {
        synthSys.playPickup(audioEngine);
      }
      break;
    }
    case 'victory':
      if (!audioEngine.tryPlayWav('victory_fanfare', { gain: 0.72, jitter: 0.01, minGapMs: 500 })) {
        synthSys.playVictoryFanfare(audioEngine);
      }
      break;
    case 'teleport':
      if (!audioEngine.tryPlayWav('weapon_teleport', { gain: 0.68, jitter: 0.05, worldX: wx })) {
        synthSys.playTeleport(audioEngine);
      }
      break;
    case 'melee_hit':
      if (
        !audioEngine.tryPlayWav('weapon_irontail_hit', { gain: 0.78, jitter: 0.06, worldX: wx }) &&
        !audioEngine.tryPlayVariantWav(['impact_character', 'impact_character_b'], {
          gain: 0.78,
          jitter: 0.08,
          worldX: wx,
        })
      ) {
        synthSys.playMeleeWhack(audioEngine);
      }
      break;
    case 'dig_tick':
      if (
        !audioEngine.tryPlayVariantWav(['impact_dirt', 'impact_dirt_b'], {
          gain: 0.35,
          jitter: 0.14,
          worldX: wx,
          minGapMs: 90,
        })
      ) {
        synthSys.playDigTick(audioEngine);
      }
      break;
    case 'lightning_strike':
      if (!audioEngine.tryPlayWav('weapon_thunder_strike', { gain: 0.78, jitter: 0.07, worldX: wx })) {
        synthSys.playLightningZap(audioEngine);
      }
      break;
    case 'hyper_beam_charge':
      if (!audioEngine.tryPlayWav('weapon_charge', { gain: 0.65, jitter: 0.03, worldX: wx })) {
        synthSys.playChargeUp(audioEngine, 0.8);
      }
      break;
    case 'hyper_beam_fire':
      if (!audioEngine.tryPlayWav('weapon_hyperbeam_fire', { gain: 0.85, jitter: 0.03, worldX: wx })) {
        synthSys.playHyperBeamFire(audioEngine);
      }
      audioEngine.playWav('explosion_energy', { gain: 0.62, jitter: 0.04, worldX: wx, minGapMs: 120 });
      break;
    case 'vine_attach':
      if (!audioEngine.tryPlayWav('weapon_rope', { gain: 0.55, jitter: 0.08, worldX: wx })) {
        synthSys.playVineSnap(audioEngine);
      }
      break;
    case 'mine_beep':
      if (!audioEngine.tryPlayWav('mine_triggered', { gain: 0.62, jitter: 0.03, worldX: wx })) {
        synthSys.playMineBeep(audioEngine);
      }
      break;
    case 'sudden_death':
      if (!audioEngine.tryPlayWav('sudden_death_alert', { gain: 0.78, jitter: 0.01 })) {
        synthSys.playSuddenDeathAlarm(audioEngine);
      }
      narratorEngine.play('sudden_death', { force: true });
      break;
    case 'speech_bubble':
      synthSys.playWormVoice(audioEngine, event.text?.length ?? 8);
      break;
    case 'worm_bounce':
      if (!audioEngine.tryPlayWav('character_bounce', { gain: 0.45, jitter: 0.12, worldX: wx })) {
        synthSys.playWormThud(audioEngine);
      }
      break;
    case 'worm_skid':
      audioEngine.playWav('character_slide', { gain: 0.34, jitter: 0.1, worldX: wx, minGapMs: 180 });
      break;
    case 'ko_countdown':
      if (event.skinId) {
        audioEngine.playCry(event.skinId, wx, 0.58);
      }
      if (!audioEngine.tryPlayWav('voice_ko', { gain: 0.62, jitter: 0.08, worldX: wx })) {
        synthSys.playKoFuse(audioEngine);
      }
      break;
    case 'kill_cam':
      if (!audioEngine.tryPlayWav('killcam_whoosh', { gain: 0.76, jitter: 0.02, worldX: wx })) {
        synthSys.playKillCamWhoosh(audioEngine);
      }
      audioEngine.playWav('final_impact', { gain: 0.65, jitter: 0.02, worldX: wx, minGapMs: 200 });
      break;
    case 'evolution':
      if (!audioEngine.tryPlayWav('evolution_complete', { gain: 0.74, jitter: 0.02, worldX: wx })) {
        synthSys.playEvolutionChime(audioEngine);
      }
      if (event.skinId) {
        audioEngine.playCry(event.skinId, wx, 0.58);
      }
      narratorEngine.play('evolution');
      break;
    case 'combo': {
      const cnt = event.value ?? 2;
      const comboWav = cnt >= 4 ? 'combo_x4' : cnt === 3 ? 'combo_x3' : 'combo_x2';
      if (!audioEngine.tryPlayWav(comboWav, { gain: 0.74, jitter: 0.03, worldX: wx })) {
        synthSys.playComboSpark(audioEngine);
      }
      narratorEngine.play('combo');
      break;
    }
    case 'weather_change': {
      const wId = event.text ?? 'clear';
      const wWav = wId === 'clear' ? 'weather_clear' : `weather_${wId}_start`;
      audioEngine.playWav(wWav, { gain: 0.58, jitter: 0.03, minGapMs: 400 });
      narratorEngine.playWeather(wId);
      break;
    }
    case 'biome_event':
      if (!audioEngine.tryPlayWav('biome_event', { gain: 0.62, jitter: 0.05, worldX: wx })) {
        synthSys.playTeleport(audioEngine);
      }
      break;
    case 'story_prop_break':
      if (!audioEngine.tryPlayWav('crate_open', { gain: 0.7, jitter: 0.06, worldX: wx })) {
        synthSys.playPickup(audioEngine);
      }
      break;
    case 'story_twist':
      if (!audioEngine.tryPlayWav('biome_event', { gain: 0.66, jitter: 0.03, worldX: wx, minGapMs: 400 })) {
        synthSys.playTeleport(audioEngine);
      }
      break;
    case 'grudge':
      if (!audioEngine.tryPlayWav('voice_angry', { gain: 0.6, jitter: 0.08, worldX: wx })) {
        synthSys.playPickup(audioEngine);
      }
      break;
    case 'item_trigger': {
      const itemId = event.text ?? '';
      const itemWav = itemId ? `item_${itemId}` : 'item_pickup';
      if (
        !audioEngine.tryPlayWav(itemWav, { gain: 0.68, jitter: 0.04, worldX: wx }) &&
        !audioEngine.tryPlayWav('item_pickup', { gain: 0.62, jitter: 0.05, worldX: wx })
      ) {
        synthSys.playPickup(audioEngine);
      }
      break;
    }
    case 'legendary_event':
      if (!audioEngine.tryPlayWav('legendary_appear', { gain: 0.78, jitter: 0.02, worldX: wx })) {
        synthSys.playHolyChoir(audioEngine);
      }
      narratorEngine.play('legendary');
      break;
    case 'girder_place':
      audioEngine.playWav('weapon_girder_place', { gain: 0.65, jitter: 0.06, worldX: wx });
      break;
    case 'turn_start':
      audioEngine.playWav(event.isEnemyTurn ? 'turn_enemy' : 'turn_player', {
        gain: 0.42,
        jitter: 0.03,
        minGapMs: 250,
      });
      if (event.skinId) {
        audioEngine.playCry(event.skinId, wx, 0.44);
      }
      narratorEngine.play(event.isEnemyTurn ? 'enemy_turn' : 'your_turn');
      break;
    case 'turn_timeout':
      audioEngine.playWav('turn_timeout', { gain: 0.65, jitter: 0.02, minGapMs: 300 });
      narratorEngine.play('time_up');
      break;
    case 'footstep':
      audioEngine.playFootstep(event.material ?? event.value ?? 1, wx);
      break;
    case 'shield_activate':
      audioEngine.playWav('shield_activate', { gain: 0.7, jitter: 0.04, worldX: wx });
      break;
    case 'shield_block':
      audioEngine.playWav('shield_break', { gain: 0.75, jitter: 0.05, worldX: wx });
      audioEngine.playWav('impact_shield', { gain: 0.65, jitter: 0.06, worldX: wx });
      break;
    case 'heal_pulse':
      audioEngine.playWav('healing', { gain: 0.72, jitter: 0.04, worldX: wx });
      break;
    case 'perfect_shot':
      audioEngine.playWav('critical_hit', { gain: 0.75, jitter: 0.03, worldX: wx });
      audioEngine.playWav('weapon_max_power', { gain: 0.5, jitter: 0.03, worldX: wx });
      narratorEngine.play('critical');
      break;
    case 'skillshot': {
      const txt = event.text ?? '';
      if (txt.includes('TRIPLE')) {
        audioEngine.playWav('triple_ko', { gain: 0.78, jitter: 0.01, worldX: wx });
        narratorEngine.play('triple_ko');
      } else if (txt.includes('DOBLE') || txt.includes('DOUBLE')) {
        audioEngine.playWav('double_ko', { gain: 0.76, jitter: 0.01, worldX: wx });
        narratorEngine.play('double_ko');
      } else {
        audioEngine.playWav('comeback', { gain: 0.7, jitter: 0.02, worldX: wx });
        narratorEngine.play('comeback');
      }
      break;
    }
    case 'terrain_collapse':
      audioEngine.playWav('terrain_collapse', { gain: 0.68, jitter: 0.08, worldX: wx, minGapMs: 250 });
      break;
    case 'status_apply': {
      const st = event.statusKind ?? 'burn';
      audioEngine.playWav(`status_${st}_apply`, { gain: 0.58, jitter: 0.05, worldX: wx, minGapMs: 120 });
      break;
    }
    case 'status_tick': {
      const st = event.statusKind ?? 'burn';
      audioEngine.playWav(`status_${st}_tick`, { gain: 0.48, jitter: 0.06, worldX: wx, minGapMs: 120 });
      break;
    }
    case 'status_cure':
      audioEngine.playWav('status_cure', { gain: 0.55, jitter: 0.04, worldX: wx, minGapMs: 150 });
      break;
    case 'first_blood':
      audioEngine.playWav('first_ko', { gain: 0.75, jitter: 0.02, worldX: wx });
      narratorEngine.play('first_blood');
      break;
    case 'team_eliminated':
      audioEngine.playWav('team_eliminated', { gain: 0.76, jitter: 0.02, worldX: wx });
      narratorEngine.play('team_eliminated');
      break;
    case 'last_worm':
      audioEngine.playWav('last_worm_alert', { gain: 0.7, jitter: 0.02, worldX: wx });
      narratorEngine.play('last_worm');
      break;
    case 'friendly_fire':
      audioEngine.playWav('voice_taunt', { gain: 0.55, jitter: 0.08, worldX: wx });
      narratorEngine.play('friendly_fire');
      break;
    case 'miss_shot':
      audioEngine.playWav('voice_missed', { gain: 0.52, jitter: 0.08, worldX: wx });
      narratorEngine.play('miss');
      break;
    default:
      break;
  }
}
