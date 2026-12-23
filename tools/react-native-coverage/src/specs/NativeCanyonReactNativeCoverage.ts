import type { TurboModule } from "react-native";
import { TurboModuleRegistry } from "react-native";

export interface Spec extends TurboModule {
  start(): Promise<boolean>;
  readRequest(): Promise<string>;
  respond(requestId: string, json: string): Promise<boolean>;
}

export default TurboModuleRegistry.get<Spec>("CanyonReactNativeCoverage");
