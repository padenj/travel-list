import { Button, Menu } from '@mantine/core';
import { IconBed, IconCar, IconPlane, IconPlus, IconTicket } from '@tabler/icons-react';

interface AddMenuProps {
  onAddFlight: () => void;
  onAddLodging: () => void;
  onAddCarRental: () => void;
  onAddActivity: () => void;
  className?: string;
}

export function AddMenu({ onAddFlight, onAddLodging, onAddCarRental, onAddActivity, className }: AddMenuProps) {
  return (
    <Menu position="bottom-end" withinPortal>
      <Menu.Target>
        <Button className={className} leftSection={<IconPlus size={16} />}>Add</Button>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Item leftSection={<IconPlane size={14} />} onClick={onAddFlight}>Flight</Menu.Item>
        <Menu.Item leftSection={<IconBed size={14} />} onClick={onAddLodging}>Lodging</Menu.Item>
        <Menu.Item leftSection={<IconCar size={14} />} onClick={onAddCarRental}>Car rental</Menu.Item>
        <Menu.Item leftSection={<IconTicket size={14} />} onClick={onAddActivity}>Activity</Menu.Item>
      </Menu.Dropdown>
    </Menu>
  );
}
