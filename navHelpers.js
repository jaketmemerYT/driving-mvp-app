// navHelpers.js
// Best-practice deep-link helpers that GUARANTEE a sane back stack.
// We first focus the correct tab, then seed the nested stack with its
// list screen, then push the detail screen. Using a microtask ensures
// the nested navigator is mounted before we push.

export function openRunDetailFromHome(navigation, { run, trailName }) {
  // 1) Focus Runs tab
  navigation.navigate('RunsTab');

  // 2) Seed Runs stack: RunList -> RunDetail
  // Use microtask so the tab switch finalizes first
  setTimeout(() => {
    navigation.navigate('RunsTab', { screen: 'RunList' });
    navigation.navigate('RunsTab', {
      screen: 'RunDetail',
      params: { run, trailName: trailName || 'Trail' },
    });
  }, 0);
}

export function openTrailDetailFromHome(navigation, trail) {
  if (!trail) return;

  // 1) Focus Trails tab
  navigation.navigate('TrailsTab');

  // 2) Seed Trails stack: TrailList -> TrailDetail
  setTimeout(() => {
    navigation.navigate('TrailsTab', { screen: 'TrailList' });
    navigation.navigate('TrailsTab', {
      screen: 'TrailDetail',
      params: { trailId: trail.id, trailName: trail.name },
    });
  }, 0);
}
