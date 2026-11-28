// App.js
import React, { useContext } from 'react';
import { Button, View, ActivityIndicator, Text, StyleSheet } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import {
  createBottomTabNavigator
} from '@react-navigation/bottom-tabs';
import {
  createNativeStackNavigator
} from '@react-navigation/native-stack';
import { MaterialIcons } from '@expo/vector-icons';

import { UserProvider, UserContext } from './UserContext';

// --- Import your screen components ---
import Home        from './Home';

import TrailList   from './TrailList';
import TrailDetail from './TrailDetail';
import AddTrail    from './AddTrail';
import Tracker     from './Tracker';

import RunList     from './RunList';
import AddRun      from './AddRun';
import RunDetail   from './RunDetail';

import GroupList   from './GroupList';
import GroupDetail from './GroupDetail';
import AddGroup    from './AddGroup';
import GroupInvitations from './GroupInvitations';

import CategoryList from './CategoryList';
import AddCategory  from './AddCategory';

import ProfileHome  from './ProfileHome';
import Contact      from './Contact';
import VehicleList  from './VehicleList';
import AddVehicle   from './AddVehicle';
import Preferences  from './Preferences';
import UserList     from './UserList';
import AddUser      from './AddUser';
import Login        from './Login';
import AdminPanel   from './AdminPanel';
import AdminSettings from './AdminSettings';
import AdminUsers   from './AdminUsers';
// ---------------------------------------

const AuthStack = createNativeStackNavigator();
const Tab       = createBottomTabNavigator();
const Stack     = createNativeStackNavigator();

// 1) Authentication flow (profile selection / create)
function AuthNavigator() {
  return (
    <AuthStack.Navigator screenOptions={{ headerTitleAlign: 'center' }}>
      <AuthStack.Screen
        name="UserList"
        component={UserList}
        options={{ title: 'Select Profile' }}
      />
      <AuthStack.Screen
        name="Login"
        component={Login}
        options={{ title: 'Sign In' }}
      />
      <AuthStack.Screen
        name="AddUser"
        component={AddUser}
        options={{ title: 'New Profile' }}
      />
    </AuthStack.Navigator>
  );
}

// 2) Trails stack (includes AddTrail)
function TrailsStack() {
  return (
    <Stack.Navigator>
      <Stack.Screen
        name="TrailList"
        component={TrailList}
        options={({ navigation }) => ({
          title: 'Trails',
          headerRight: () => (
            <Button
              title="New"
              onPress={() => navigation.navigate('AddTrail')}
            />
          ),
        })}
      />
      <Stack.Screen
        name="TrailDetail"
        component={TrailDetail}
        options={{ title: 'Trail' }}
      />
      <Stack.Screen
        name="AddTrail"
        component={AddTrail}
        options={{ title: 'New Trail' }}
      />
      <Stack.Screen
        name="Tracker"
        component={Tracker}
        options={{ title: 'Tracker' }}
      />
    </Stack.Navigator>
  );
}

// 3) Runs stack
function RunsStack() {
  return (
    <Stack.Navigator>
      <Stack.Screen
        name="RunList"
        component={RunList}
        options={({ navigation }) => ({
          title: 'My Runs',
          headerRight: () => (
            <Button
              title="New"
              onPress={() => navigation.navigate('AddRun')}
            />
          ),
        })}
      />
      <Stack.Screen
        name="AddRun"
        component={AddRun}
        options={{ title: 'New Run' }}
      />
      <Stack.Screen
        name="RunDetail"
        component={RunDetail}
        options={{ title: 'Run Detail' }}
      />
      <Stack.Screen
        name="Tracker"
        component={Tracker}
        options={{ title: 'Tracker' }}
      />
    </Stack.Navigator>
  );
}

// 4) Groups stack
function GroupsStack() {
  return (
    <Stack.Navigator>
      <Stack.Screen
        name="GroupList"
        component={GroupList}
        options={({ navigation }) => ({
          title: 'Groups',
          headerRight: () => (
            <Button
              title="New"
              onPress={() => navigation.navigate('AddGroup')}
            />
          ),
        })}
      />
      <Stack.Screen
        name="AddGroup"
        component={AddGroup}
        options={{ title: 'New Group' }}
      />
      <Stack.Screen
        name="GroupDetail"
        component={GroupDetail}
        options={{ title: 'Group Details' }}
      />
      <Stack.Screen
        name="GroupInvitations"
        component={GroupInvitations}
        options={{ title: 'Invitations' }}
      />
    </Stack.Navigator>
  );
}

// 5) Categories stack
function CategoriesStack() {
  return (
    <Stack.Navigator>
      <Stack.Screen
        name="CategoryList"
        component={CategoryList}
        options={({ navigation }) => ({
          title: 'Categories',
          headerRight: () => (
            <Button
              title="New"
              onPress={() => navigation.navigate('AddCategory')}
            />
          ),
        })}
      />
      <Stack.Screen
        name="AddCategory"
        component={AddCategory}
        options={{ title: 'New Category' }}
      />
    </Stack.Navigator>
  );
}

// 6) Profile stack
function ProfileStack() {
  return (
    <Stack.Navigator initialRouteName="ProfileHome">
      <Stack.Screen
        name="ProfileHome"
        component={ProfileHome}
        options={{ title: 'Profile' }}
      />
      <Stack.Screen
        name="AdminPanel"
        component={AdminPanel}
        options={{ title: 'Admin Panel' }}
      />
      <Stack.Screen
        name="AdminSettings"
        component={AdminSettings}
        options={{ title: 'SMS Targets' }}
      />
      <Stack.Screen
        name="AdminUsers"
        component={AdminUsers}
        options={{ title: 'User Roles' }}
      />
      <Stack.Screen
        name="Contact"
        component={Contact}
        options={{ title: 'Contact Info' }}
      />
      <Stack.Screen
        name="VehicleList"
        component={VehicleList}
        options={{ title: 'My Vehicles' }}
      />
      <Stack.Screen
        name="AddVehicle"
        component={AddVehicle}
        options={{ title: 'New Vehicle' }}
      />
      <Stack.Screen
        name="Preferences"
        component={Preferences}
        options={{ title: 'Preferences' }}
      />
      <Stack.Screen
        name="GroupInvitations"
        component={GroupInvitations}
        options={{ title: 'Group Invitations' }}
      />
      <Stack.Screen
        name="UserList"
        component={UserList}
        options={{ title: 'Switch Profile' }}
      />
      <Stack.Screen
        name="Login"
        component={Login}
        options={{ title: 'Sign In' }}
      />
      <Stack.Screen
        name="AddUser"
        component={AddUser}
        options={{ title: 'New Profile' }}
      />
    </Stack.Navigator>
  );
}

// 7) Main tabs—including the new HomeTab
function MainTabs() {
  const { pendingInvitations } = useContext(UserContext);
  const inviteCount = pendingInvitations?.length || 0;

  return (
    <Tab.Navigator
      initialRouteName="HomeTab"
      screenOptions={{ headerShown: false }}
    >
      <Tab.Screen
        name="HomeTab"
        component={Home}
        options={{
          tabBarLabel: 'Home',
          tabBarIcon: ({ color, size }) => (
            <MaterialIcons name="home" size={size} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="TrailsTab"
        component={TrailsStack}
        options={{
          tabBarLabel: 'Trails',
          tabBarIcon: ({ color, size }) => (
            <MaterialIcons name="map" size={size} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="RunsTab"
        component={RunsStack}
        options={{
          tabBarLabel: 'Runs',
          tabBarIcon: ({ color, size }) => (
            <MaterialIcons name="timer" size={size} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="GroupsTab"
        component={GroupsStack}
        options={{
          tabBarLabel: 'Groups',
          tabBarIcon: ({ color, size }) => (
            <MaterialIcons name="group" size={size} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="CategoriesTab"
        component={CategoriesStack}
        options={{
          tabBarLabel: 'Categories',
          tabBarIcon: ({ color, size }) => (
            <MaterialIcons name="label" size={size} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="ProfileTab"
        component={ProfileStack}
        options={{
          tabBarLabel: 'Profile',
          tabBarIcon: ({ color, size }) => (
            <View style={styles.tabIconWrap}>
              <MaterialIcons name="person" size={size} color={color} />
              {inviteCount > 0 ? <View style={styles.tabBadgeDot} /> : null}
            </View>
          ),
        }}
      />
    </Tab.Navigator>
  );
}

function BackendOfflineScreen({ error, onRetry }) {
  return (
    <View style={styles.offlineContainer}>
      <Text style={styles.offlineTitle}>Backend unavailable</Text>
      <Text style={styles.offlineText}>
        {error || 'Unable to reach the backend service. Please check your connection or try again later.'}
      </Text>
      <Button title="Retry" onPress={onRetry} />
    </View>
  );
}

// 8) Root: if no user, go into Auth; else show MainTabs
function AppInner() {
  const { user, authLoading, backendStatus, backendError, retryStartup } = useContext(UserContext);

  if (authLoading) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator size="large" />
      </View>
    );
  }

  if (!user && backendStatus === 'offline') {
    return <BackendOfflineScreen error={backendError} onRetry={retryStartup} />;
  }

  return (
    <NavigationContainer>
      {user ? <MainTabs /> : <AuthNavigator />}
    </NavigationContainer>
  );
}

const styles = StyleSheet.create({
  offlineContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    backgroundColor: '#fff',
  },
  offlineTitle: {
    fontSize: 22,
    fontWeight: '700',
    marginBottom: 12,
    textAlign: 'center',
  },
  offlineText: {
    fontSize: 16,
    marginBottom: 24,
    textAlign: 'center',
    color: '#475569',
  },
  tabIconWrap: {
    position: 'relative',
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabBadgeDot: {
    position: 'absolute',
    top: -1,
    right: -1,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#DC2626',
    borderWidth: 1.5,
    borderColor: '#fff',
  },
});

// 9) Wrap with UserProvider
export default function App() {
  return (
    <UserProvider>
      <AppInner />
    </UserProvider>
  );
}
