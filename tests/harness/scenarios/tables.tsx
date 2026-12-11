import { AppDataWorkspace } from '../../../apps/editor/src/features/appdata';
import { appDataKeys } from '../../../apps/editor/src/features/appdata/query-keys';
import { resetAppDataStub } from '../stubs/appdata-service-stub';
import { PROJECT_ID, harnessQueryClient } from '../seed';
import { seedEditor } from '../seed';
import type { Scenario } from '../scenario';

export const tables: Scenario = {
  name: 'tables',
  description: 'The app database designer (Tables) against an in-memory stand-in for the network service.',
  seed: () => {
    seedEditor({ elements: [] });
    resetAppDataStub();
    harnessQueryClient.removeQueries({ queryKey: appDataKeys.all });
  },
  render: () => (
    <div className="h-screen w-screen">
      <AppDataWorkspace projectId={PROJECT_ID} />
    </div>
  ),
};
