// client/src/components/SettingsExpenseCategories.tsx
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActionIcon, Alert, Badge, Button, Card, Group, Stack, Table, Text, TextInput } from '@mantine/core';
import { IconArchive, IconArchiveOff, IconArrowDown, IconArrowUp, IconLock, IconPencil, IconTrash } from '@tabler/icons-react';
import { ExpenseCategory } from '../types/trip';
import { expenseCategoryApi } from '../api/expenseCategoryApi';

const countLabel = (n: number) => `${n} transaction${n === 1 ? '' : 's'}`;

export default function SettingsExpenseCategories(): React.ReactElement {
  const [categories, setCategories] = useState<ExpenseCategory[]>([]);
  const [name, setName] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  const load = useCallback(async () => {
    setCategories(await expenseCategoryApi.list(true));
  }, []);

  useEffect(() => {
    load().catch(err => setError(err instanceof Error ? err.message : 'Failed to load categories'));
  }, [load]);

  // Serialises actions: busy covers the action and the reload, so indexes never go stale mid-request.
  const run = async (action: () => Promise<unknown>) => {
    if (busyRef.current) return false;
    busyRef.current = true;
    setBusy(true);
    try {
      setError(null);
      try {
        await action();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Something went wrong');
        return false;
      }
      try {
        await load();
      } catch {
        setError("Couldn't reload categories");
      }
      return true;
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const add = async () => {
    if (await run(() => expenseCategoryApi.create(name))) setName('');
  };

  const saveRename = async (id: string) => {
    if (await run(() => expenseCategoryApi.update(id, { name: renameValue }))) setRenamingId(null);
  };

  // `position` is the index in the full list, archived included.
  const move = (c: ExpenseCategory, index: number, delta: -1 | 1) =>
    run(() => expenseCategoryApi.update(c.id, { position: index + delta }));

  return (
    <Card>
      <Stack gap="sm">
        <div>
          <Text fw={600}>Expense categories</Text>
          <Text size="sm" c="dimmed">
            Categories group a trip's expenses. Flight, Lodging, Transit and Cash withdrawal are built in and can only be reordered.
          </Text>
        </div>
        {error && <Alert color="red">{error}</Alert>}

        <Group gap="xs" align="flex-end">
          <TextInput style={{ flex: 1 }} label="New category" placeholder="e.g. Laundry" value={name}
            onChange={e => setName(e.currentTarget.value)} />
          <Button onClick={add} disabled={!name.trim() || busy}>Add</Button>
        </Group>

        <Table verticalSpacing="xs">
          <Table.Tbody>
            {categories.map((c, i) => (
              <Table.Tr key={c.id} style={c.archived ? { opacity: 0.6 } : undefined}>
                <Table.Td w={64}>
                  <Group gap={2} wrap="nowrap">
                    <ActionIcon variant="subtle" size="sm" aria-label={`Move ${c.name} up`} disabled={busy || i === 0} onClick={() => move(c, i, -1)}>
                      <IconArrowUp size={14} />
                    </ActionIcon>
                    <ActionIcon variant="subtle" size="sm" aria-label={`Move ${c.name} down`} disabled={busy || i === categories.length - 1}
                      onClick={() => move(c, i, 1)}>
                      <IconArrowDown size={14} />
                    </ActionIcon>
                  </Group>
                </Table.Td>
                <Table.Td>
                  {renamingId === c.id ? (
                    <Group gap="xs" wrap="nowrap">
                      <TextInput size="xs" aria-label={`Name for ${c.name}`} value={renameValue} onChange={e => setRenameValue(e.currentTarget.value)} />
                      <Button size="compact-xs" disabled={busy} onClick={() => saveRename(c.id)}>Save</Button>
                      <Button size="compact-xs" variant="default" onClick={() => setRenamingId(null)}>Cancel</Button>
                    </Group>
                  ) : (
                    <Group gap="xs">
                      <Text size="sm">{c.name}</Text>
                      {c.systemKey && <Badge size="xs" color="gray" leftSection={<IconLock size={10} />}>Built-in</Badge>}
                      {c.archived && <Badge size="xs" color="gray">Archived</Badge>}
                    </Group>
                  )}
                </Table.Td>
                <Table.Td><Text size="sm" c="dimmed">{countLabel(c.transactionCount)}</Text></Table.Td>
                <Table.Td ta="right">
                  {c.systemKey ? null : confirmingId === c.id ? (
                    <Group gap={4} justify="flex-end" wrap="nowrap">
                      <Text size="xs">Delete?</Text>
                      <Button size="compact-xs" color="red" disabled={busy} onClick={async () => { await run(() => expenseCategoryApi.remove(c.id)); setConfirmingId(null); }}>Confirm</Button>
                      <Button size="compact-xs" variant="default" onClick={() => setConfirmingId(null)}>Cancel</Button>
                    </Group>
                  ) : (
                    <Group gap={4} justify="flex-end" wrap="nowrap">
                      <ActionIcon variant="subtle" size="sm" aria-label={`Rename ${c.name}`}
                        onClick={() => { setRenamingId(c.id); setRenameValue(c.name); }}>
                        <IconPencil size={14} />
                      </ActionIcon>
                      {c.archived ? (
                        <ActionIcon variant="subtle" size="sm" aria-label={`Unarchive ${c.name}`} disabled={busy}
                          onClick={() => run(() => expenseCategoryApi.update(c.id, { archived: false }))}>
                          <IconArchiveOff size={14} />
                        </ActionIcon>
                      ) : (
                        <ActionIcon variant="subtle" size="sm" aria-label={`Archive ${c.name}`} disabled={busy}
                          onClick={() => run(() => expenseCategoryApi.update(c.id, { archived: true }))}>
                          <IconArchive size={14} />
                        </ActionIcon>
                      )}
                      {c.transactionCount === 0 && (
                        <ActionIcon variant="subtle" color="red" size="sm" aria-label={`Delete ${c.name}`} onClick={() => setConfirmingId(c.id)}>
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
      </Stack>
    </Card>
  );
}
