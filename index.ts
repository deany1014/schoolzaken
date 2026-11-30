import { registerRootComponent } from 'expo';

import App from './App';
// Defines the background check; must load before anything else runs.
import './src/meldingen';
// Home screen widget: its handler runs headless, also when the app is closed.
import './src/widget';

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
registerRootComponent(App);
