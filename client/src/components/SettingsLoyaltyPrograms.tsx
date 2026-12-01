// client/src/components/SettingsLoyaltyPrograms.tsx
import React, { useCallback, useEffect, useState } from 'react';
import { ActionIcon, Alert, Badge, Button, Card, Group, Stack, Table, Text, TextInput } from '@mantine/core';
import { IconArchive, IconArchiveOff, IconPencil, IconTrash } from '@tabler/icons-react';
import { LoyaltyProgram } from '../types/trip';
import { loyaltyProgramApi } from '../api/loyaltyProgramApi';

const usageLabel = (n: number) => (n === 0 ? 'Not used' : `Used ${n} time${n === 1 ? '' : 's'}`);

export default function SettingsLoyaltyPrograms(): React.ReactElement {
  const [programs, setPrograms] = useState<LoyaltyProgram[]>([]);
  const [name, setName] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setPrograms(await loyaltyProgramApi.list(true));
  }, []);

  useEffect(() => {
    load().catch(err => setError(err instanceof Error ? err.message : 'Failed to load loyalty programs'));
  }, [load]);

  const run = async (action: () => Promise<unknown>) => {
    try {
      setError(null);
      await action();
      await load();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
      return false;
    }
  };

  const add = async () => {
    if (await run(() => loyaltyProgramApi.create(name))) setName('');
  };

  const saveRename = async (id: string) => {
    if (await run(() => loyaltyProgramApi.update(id, { name: renameValue }))) setRenamingId(null);
  };

  return (
    <Card>
      <Stack gap="sm">
        <div>
          <Text fw={600}>Loyalty programs</Text>
          <Text size="sm" c="dimmed">
            Programs your family earns or spends points with, e.g. "World of Hyatt". Points are totalled per program on each trip.
          </Text>
        </div>
        {error && <Alert color="red">{error}</Alert>}

        <Group gap="xs" align="flex-end">
          <TextInput style={{ flex: 1 }} label="New loyalty program" placeholder="e.g. World of Hyatt" value={name}
            onChange={e => setName(e.currentTarget.value)} />
          <Button onClick={add} disabled={!name.trim()}>Add</Button>
        </Group>

        {programs.length === 0 ? (
          <Text size="sm" c="dimmed">No loyalty programs yet</Text>
        ) : (
          <Table verticalSpacing="xs">
            <Table.Tbody>
              {programs.map(p => (
                <Table.Tr key={p.id} style={p.archived ? { opacity: 0.6 } : undefined}>
                  <Table.Td>
                    {renamingId === p.id ? (
                      <Group gap="xs" wrap="nowrap">
                        <TextInput size="xs" aria-label={`Name for ${p.name}`} value={renameValue} onChange={e => setRenameValue(e.currentTarget.value)} />
                        <Button size="compact-xs" onClick={() => saveRename(p.id)}>Save</Button>
                        <Button size="compact-xs" variant="default" onClick={() => setRenamingId(null)}>Cancel</Button>
                      </Group>
                    ) : (
                      <Group gap="xs">
                        <Text size="sm">{p.name}</Text>
                        {p.archived && <Badge size="xs" color="gray">Archived</Badge>}
                      </Group>
                    )}
                  </Table.Td>
                  <Table.Td><Text size="sm" c="dimmed">{usageLabel(p.usageCount)}</Text></Table.Td>
                  <Table.Td ta="right">
                    {confirmingId === p.id ? (
                      <Group gap={4} justify="flex-end" wrap="nowrap">
                        <Text size="xs">Delete?</Text>
                        <Button size="compact-xs" color="red" onClick={async () => { await run(() => loyaltyProgramApi.remove(p.id)); setConfirmingId(null); }}>Confirm</Button>
                        <Button size="compact-xs" variant="default" onClick={() => setConfirmingId(null)}>Cancel</Button>
                      </Group>
                    ) : (
                      <Group gap={4} justify="flex-end" wrap="nowrap">
                        <ActionIcon variant="subtle" size="sm" aria-label={`Rename ${p.name}`}
                          onClick={() => { setRenamingId(p.id); setRenameValue(p.name); }}>
                          <IconPencil size={14} />
                        </ActionIcon>
                        {p.archived ? (
                          <ActionIcon variant="subtle" size="sm" aria-label={`Unarchive ${p.name}`}
                            onClick={() => run(() => loyaltyProgramApi.update(p.id, { archived: false }))}>
                            <IconArchiveOff size={14} />
                          </ActionIcon>
                        ) : (
                          <ActionIcon variant="subtle" size="sm" aria-label={`Archive ${p.name}`}
                            onClick={() => run(() => loyaltyProgramApi.update(p.id, { archived: true }))}>
                            <IconArchive size={14} />
                          </ActionIcon>
                        )}
                        {p.usageCount === 0 && (
                          <ActionIcon variant="subtle" color="red" size="sm" aria-label={`Delete ${p.name}`} onClick={() => setConfirmingId(p.id)}>
                            <IconTrash size={14} />
                          </ActionIcon>
                        )}
                      </Group>
                    )}
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        )}
      </Stack>
    </Card>
  );
}
