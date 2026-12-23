import { Button } from '../ui/button';
import { useNavigate } from 'react-router-dom';
import { v4 as uuidv4 } from 'uuid';
import { Video } from 'lucide-react';

/**
 * Button that creates a unique room ID and navigates the user into the call room.
 */
export default function CreateRoom() {
  const navigate = useNavigate();

  const createRoom = () => {
    const id = uuidv4();
    navigate(`/room/${id}`);
  };

  return (
    <Button
      onClick={createRoom}
      size="lg"
      className="rounded-full px-6 bg-emerald-700 hover:bg-emerald-800 text-white font-semibold gap-2 shadow-md shadow-emerald-700/20 transition-all hover:-translate-y-0.5">
      <Video className="w-4 h-4" />
      Create Room
    </Button>
  );
}
